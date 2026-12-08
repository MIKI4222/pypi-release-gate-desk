import { createClient, isSuccessful } from "genlayer-js";
import { studioDevnet } from "genlayer-js/chains";
import { TransactionHashVariant } from "genlayer-js/types";
import { ADDRESS, CONTRACT, EXPLORER, TX_HASH, scanState } from "./domain.js";

export const NETWORK = studioDevnet.id;
export const RPC = studioDevnet.rpcUrls.default.http[0];
export const reader = createClient({chain: studioDevnet});

function read(functionName, args) {
  return reader.readContract({address: CONTRACT, functionName, args, transactionHashVariant: TransactionHashVariant.LATEST_FINAL});
}

const argsFor = ({project, version}) => [project, version];
export const checkpoint = async pair => JSON.parse(await read("get_checkpoint", argsFor(pair)));
export const getHistory = async (pair, seq) => {
  const response = await read("get_history", [...argsFor(pair), BigInt(seq)]);
  return response ? JSON.parse(response) : null;
};

export async function loadRelease(pair) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const cp = await checkpoint(pair);
    if (cp.sequence === "0") return {cp, files: {}};
    const raw = await read("get_manifest", argsFor(pair));
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    if (hash === cp.manifest_sha256) return {cp, files: JSON.parse(raw).files};
  }
  throw new Error("The finalized checkpoint changed during the read. Try again.");
}

export const gate = (pair, filename, digest, seq, minimum, override = false) =>
  read("artifact_gate", [...argsFor(pair), filename, digest, BigInt(seq), BigInt(minimum), override]);

export async function scanRelease(pair, minimum) {
  const {cp, files} = await loadRelease(pair);
  const items = [];
  for (const digest of pair.hashes) {
    const matches = Object.entries(files).filter(([, [hash]]) => hash === digest);
    if (!matches.length) {
      const decision = cp.sequence === "0" ? "unobserved" : Number(cp.checked_at) < minimum
        ? "stale" : cp.state === "missing_release" ? "missing_release" : "unknown_hash";
      items.push({digest, decision});
    }
    for (const [filename] of matches) {
      items.push({digest, filename, decision: await gate(pair, filename, digest, cp.sequence, minimum)});
    }
  }
  return {pair, cp, items, decision: scanState(items)};
}

export async function runBatch(pins, minimum, progress = () => {}) {
  const results = new Array(pins.length);
  let next = 0;
  let completed = 0;
  async function worker() {
    while (next < pins.length) {
      const index = next++;
      const pair = pins[index];
      try { results[index] = await scanRelease(pair, minimum); }
      catch (error) { results[index] = {pair, decision:"review_required", error:explain(error), items:[]}; }
      progress(++completed);
    }
  }
  await Promise.all(Array.from({length:Math.min(4,pins.length)}, worker));
  return results;
}

export async function connectWallet(provider) {
  if (!provider?.request) throw new Error("Open this page in a browser with an EIP-1193 wallet.");
  const [account] = await provider.request({method: "eth_requestAccounts"});
  if (!ADDRESS.test(account || "")) throw new Error("Select an account in your wallet.");
  const chainId = `0x${NETWORK.toString(16)}`;
  if (Number(await provider.request({method: "eth_chainId"})) !== NETWORK) {
    const switchChain = () => provider.request({method: "wallet_switchEthereumChain", params: [{chainId}]});
    try {
      await switchChain();
    } catch (error) {
      if (error?.code !== 4902) throw error;
      await provider.request({method: "wallet_addEthereumChain", params: [{
        chainId, chainName: "GenLayer Studio Dev", nativeCurrency: {name: "Test GEN", symbol: "GEN", decimals: 18},
        rpcUrls: [RPC], blockExplorerUrls: [EXPLORER],
      }]});
      if (Number(await provider.request({method: "eth_chainId"})) !== NETWORK) await switchChain();
    }
  }
  return account;
}

export function makeWriter(account, provider, onSubmitted) {
  return createClient({chain: studioDevnet, account, provider: {
    async request(request) {
      const result = await provider.request(request);
      if (request.method === "eth_sendTransaction" && TX_HASH.test(result || "")) onSubmitted?.(result);
      return result;
    },
  }});
}

export const observation = (pair, sequence) => ({address: CONTRACT, functionName: "observe", args: [...argsFor(pair), BigInt(sequence)]});
export async function quote(writer, call) {
  const policy = await reader.getCurrentFeePolicy();
  return policy.enabled ? writer.estimateTransactionFeesForWrite(call) : null;
}
export const submit = (writer, call, fees) => writer.writeContract({
  ...call, fees: fees ? {distribution: fees.distribution, messageAllocations: fees.messageAllocations, feeValue: fees.feeValue} : undefined,
});

export async function getReceipt(hash) {
  const data = await reader.getTransaction({hash});
  const status = data.statusName || "PENDING";
  const finalized = status === "FINALIZED" || data.lifecycle?.state === "finalized";
  const canceled = status === "CANCELED" || data.lifecycle?.state === "canceled";
  return {status, finalized, canceled, success: finalized && isSuccessful(data),
    outcome: data.txExecutionResultName || data.lifecycle?.outcome || ""};
}

export function feeText(value) {
  if (value == null) return "Protocol fees disabled";
  const amount = BigInt(value);
  const unit = 10n ** 18n;
  const remainder = (amount % unit).toString().padStart(18, "0").replace(/0+$/, "");
  return `${amount / unit}${remainder ? "." + remainder : ""} test GEN`;
}

export function explain(error) {
  if (error?.code === 4001) return "The wallet request was declined.";
  return String(error?.shortMessage || error?.message || error).slice(0, 350);
}

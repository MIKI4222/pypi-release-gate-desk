import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { createAccount } from "genlayer-js";
import { NETWORK, checkpoint, connectWallet, gate, getHistory, getReceipt, makeWriter, observation, quote, reader, scanRelease, submit } from "../src/chain.js";
import { DEMO_LOCK, parseLock } from "../src/domain.js";

const [good, yanked] = parseLock(DEMO_LOCK);
const [allowed, blocked] = await Promise.all([scanRelease(good, 0), scanRelease(yanked, 0)]);
assert.equal(allowed.decision, "pass");
assert.equal(blocked.decision, "blocked");
assert.equal(blocked.items[0].decision, "blocked_yanked");
assert.equal((await getHistory(good, allowed.cp.sequence)).manifest_sha256, allowed.cp.manifest_sha256);
assert.equal(await gate(good, allowed.items[0].filename, "0".repeat(64), allowed.cp.sequence, 0), "digest_mismatch");
console.log("Live finalized reads, lockfile scan, history, and SHA-256 gate passed.");

if (process.argv.includes("--write")) {
  const pair = {project: "idna", version: "3.10"};
  const before = await checkpoint(pair);
  const account = createAccount();
  await reader.request({method: "sim_fundAccount", params: [account.address, 10]});
  const provider = {async request({method, params}) {
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
    if (method === "eth_chainId") return `0x${NETWORK.toString(16)}`;
    if (method !== "eth_sendTransaction") throw new Error(`Unexpected method ${method}`);
    const [tx] = params;
    const serializedTransaction = await account.signTransaction({
      type: "legacy", chainId: NETWORK, to: tx.to, data: tx.data, value: BigInt(tx.value),
      gas: BigInt(tx.gas), nonce: Number(tx.nonce), gasPrice: BigInt(tx.gasPrice),
    });
    return reader.sendRawTransaction({serializedTransaction});
  }};
  const signer = await connectWallet(provider);
  let captured;
  const writer = makeWriter(signer, provider, hash => {captured = hash;});
  const call = observation(pair, before.sequence);
  const hash = await submit(writer, call, await quote(writer, call));
  assert.equal(hash, captured);
  console.log(`Submitted adapter smoke write ${hash}.`);
  for (let poll = 0; poll < 45; poll++) {
    const receipt = await getReceipt(hash);
    if (receipt.finalized || receipt.canceled) {
      assert.ok(receipt.success, receipt.outcome);
      assert.equal(BigInt((await checkpoint(pair)).sequence), BigInt(before.sequence) + 1n);
      console.log("Adapter transaction finalized and advanced the checkpoint.");
      break;
    }
    if (poll === 44) throw new Error(`Still waiting for ${hash}. Check the receipt before retrying.`);
    await delay(5000);
  }
}

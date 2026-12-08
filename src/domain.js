export const CONTRACT = "0x0b08eDc8F09c078ff7eA13DE200054372C1A306C";
export const EXPLORER = "https://explorer-studio-next.genlayer.com";
export const SOURCE = "https://github.com/MIKI4222/pypi-release-gate-desk";
export const DEPLOY_TX = "0xd8f06f7ae3e1c41b2bd2000718932ca60cb141a33f1694edff315487c9d45bcd";
export const HASH = /^[a-f0-9]{64}$/i;
export const TX_HASH = /^0x[a-f0-9]{64}$/i;
export const ADDRESS = /^0x[a-f0-9]{40}$/i;
export const FILENAME = /^[A-Za-z0-9][A-Za-z0-9._+!-]{0,199}$/;
const NAME = /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/i;
const VERSION = /^(?:[1-9][0-9]*!)?[0-9]+(?:\.[0-9]+)*(?:(?:a|b|rc)[0-9]+)?(?:\.post[0-9]+)?(?:\.dev[0-9]+)?(?:\+[a-z0-9]+(?:\.[a-z0-9]+)*)?$/;
export const EXAMPLES = [
  {
    project: "requests",
    version: "2.32.3",
    digest: "70761cfe03c773ceb22aa2f671b4757976145175cdfca038c02654d061d6dcc6",
    tx: "0xc59b38c14ed394b236d4940acc61f597c62f98d84162aa81c00d1f3dff163761",
  },
  {
    project: "requests",
    version: "2.32.0",
    digest: "f2c3881dddb70d056c5bd7600a4fae312b2a300e39be6a118d30b90bd27262b5",
    tx: "0xb570c2bc301155230ab6043bd886896499d37201329e0e59d58af9d5a3abe918",
  },
];
export const DEMO_LOCK = EXAMPLES.map(({project, version, digest}) =>
  `${project}==${version} --hash=sha256:${digest}`
).join("\n");

export function release(project, version) {
  project = project.trim().toLowerCase();
  version = version.trim().toLowerCase();
  if (!NAME.test(project)) throw new Error("Enter a PyPI project name.");
  if (version.length > 80 || !VERSION.test(version)) {
    throw new Error("Enter the exact published version, such as 2.32.3.");
  }
  return {project: project.replace(/[-_.]+/g, "-"), version};
}

export function parseLock(input) {
  if (input.length > 65536) throw new Error("The lockfile exceeds 64 KiB.");
  const pins = new Map();
  let pending = "";
  let start = 0;
  let hashes = 0;
  for (const [index, raw] of input.split(/\r?\n/).entries()) {
    const stripped = raw.replace(/(?:^|\s)#.*$/, "").trim();
    if (!stripped) continue;
    if (!pending) start = index + 1;
    const continued = stripped.endsWith("\\");
    pending += (pending ? " " : "") + (continued ? stripped.slice(0, -1).trim() : stripped);
    if (continued) continue;
    if (pending === "--require-hashes") {
      pending = "";
      continue;
    }
    const match = /^([^\s=]+)\s*==\s*([^\s]+)\s+(--hash=sha256:[0-9a-f]{64}(?:\s+--hash=sha256:[0-9a-f]{64})*)$/i.exec(pending);
    if (!match) throw new Error(`Line ${start}: expected name==version with one or more SHA-256 hashes.`);
    const pair = release(match[1], match[2]);
    const key = `${pair.project}==${pair.version}`;
    const entry = pins.get(key) || {...pair, hashes: []};
    for (const part of match[3].matchAll(/--hash=sha256:([0-9a-f]{64})/gi)) {
      const digest = part[1].toLowerCase();
      if (!entry.hashes.includes(digest)) {
        entry.hashes.push(digest);
        hashes++;
      }
    }
    pins.set(key, entry);
    pending = "";
  }
  if (pending) throw new Error(`Line ${start}: incomplete line continuation.`);
  if (!pins.size) throw new Error("Add at least one dependency pin with a SHA-256 hash.");
  if (pins.size > 40 || hashes > 120) throw new Error("Split the file into batches of at most 40 releases and 120 unique hashes.");
  return [...pins.values()];
}

export function minTime(hours) {
  return hours ? Math.max(0, Math.floor(Date.now() / 1000) - hours * 3600) : 0;
}

export function releaseUrl({project, version}) {
  return "/release?" + new URLSearchParams({project, version});
}

export function label(value) {
  return (value || "checking").split("_").map((s, i) => i ? s : s[0]?.toUpperCase() + s.slice(1)).join(" ");
}

export function tone(value) {
  if (["allowed", "available", "pass", "succeeded"].includes(value)) return "green";
  if (["blocked_yanked", "blocked", "all_yanked", "missing_artifact", "missing_release", "digest_mismatch", "unknown_hash", "failed", "canceled"].includes(value)) return "red";
  return "amber";
}

export function scanState(items) {
  if (items.some(item => tone(item.decision) === "red")) return "blocked";
  return items.length && items.every(item => item.decision === "allowed") ? "pass" : "review_required";
}

export function getDate(timestamp) {
  return timestamp ? new Date(Number(timestamp) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—";
}

export function download(name, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], {type: "application/json"}));
  const link = Object.assign(document.createElement("a"), {href: url, download: name});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

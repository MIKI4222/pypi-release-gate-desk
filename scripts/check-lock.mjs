import { readFile, stat } from "node:fs/promises";
import { runBatch } from "../src/chain.js";
import { CONTRACT, minTime, parseLock } from "../src/domain.js";

try {
  const [file, value = "24", ...extra] = process.argv.slice(2);
  const hours = Number(value);
  if (!file || extra.length || !/^\d{1,3}$/.test(value) || hours > 168) {
    throw new Error("Usage: node scripts/check-lock.mjs <requirements.txt> [maximum-age-hours: 0–168]");
  }
  if ((await stat(file)).size > 65536) throw new Error("The lockfile exceeds 64 KiB.");
  const pins = parseLock(await readFile(file, "utf8"));
  const minimum = minTime(hours);
  const rows = await runBatch(pins, minimum);
  console.log(JSON.stringify({chainId:61997, contract:CONTRACT, state:"latest-final", minCheckedAt:minimum, rows}, null, 2));
  process.exitCode = rows.every(row => row.decision === "pass") ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}

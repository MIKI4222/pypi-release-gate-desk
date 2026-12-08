import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_LOCK, EXAMPLES, parseLock, release, scanState } from "../src/domain.js";

test("reads samples, comments, CRLF and continuations", () => {
  const digest = EXAMPLES[0].digest;
  assert.deepEqual(parseLock(DEMO_LOCK).map(row => row.version), ["2.32.3","2.32.0"]);
  assert.deepEqual(parseLock(["# header","--require-hashes","My_Project==1.0 \\","  --hash=sha256:" + digest + " # wheel"].join("\r\n")),
    [{project:"my-project",version:"1.0",hashes:[digest]}]);
});
test("coalesces equivalent names without accepting ambiguous syntax", () => {
  const digest = "a".repeat(64);
  assert.deepEqual(parseLock(`My_Project==1.0 --hash=sha256:${digest}\nmy-project==1.0 --hash=sha256:${digest.toUpperCase()}`),
    [{project:"my-project",version:"1.0",hashes:[digest]}]);
  for (const input of ["-r more.txt", "pkg>=1.0", "pkg==1.0", `pkg[extra]==1.0 --hash=sha256:${digest}`,
    `pkg==1.0 --hash=sha256:${digest}--hash=sha256:${digest}`, "pkg==1.0 \\"]) {
    assert.throws(() => parseLock(input));
  }
  assert.throws(() => release("requests","../../other"));
});
test("never passes a release with a blocked or unresolved artifact", () => {
  assert.equal(scanState([{decision:"allowed"},{decision:"blocked_yanked"}]), "blocked");
  assert.equal(scanState([{decision:"allowed"},{decision:"stale"}]), "review_required");
  assert.equal(scanState([{decision:"allowed"}]), "pass");
  assert.equal(scanState([]), "review_required");
});

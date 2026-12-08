# Release Gate Desk

Release Gate Desk reviews hash-pinned Python dependencies against observations recorded by the PyPI Release Gate Intelligent Contract. Release engineers can identify lockfile artifacts that were yanked, are missing from an observed manifest, or need a fresher checkpoint. The same audit runs in the browser and from the command line.

## Run the public demo

1. Open [Lockfile review](https://pypi-release-gate-desk.vercel.app/scan). Select **Load examples** and **Review lockfile**. The reference pin for `requests 2.32.3` passes. The reference pin for `requests 2.32.0` is blocked because its wheel is yanked.
2. Select a release in the report. Review the finalized manifest, choose a wheel with **Use file**, and select **Evaluate on GenLayer**. Compare the same filename using an incorrect SHA-256 to see `digest_mismatch`.
3. Open [Activity](https://pypi-release-gate-desk.vercel.app/activity) to view the public reference receipts. To create a new observation, open the release inspector, connect a funded Studio Dev wallet, estimate the fee and sign. The browser stores the transaction hash and polls for finalization.

## Contract and data flow

- **GenLayer Studio Dev** · chain ID `61997` · [PyPI Release Gate Explorer address](https://explorer-studio-next.genlayer.com/address/0x0b08eDc8F09c078ff7eA13DE200054372C1A306C).
- [Deployed contract source](contracts/pypi_release_gate.py) is the exact Python file used in Studio. [Deployment receipt](https://explorer-studio-next.genlayer.com/tx/0xd8f06f7ae3e1c41b2bd2000718932ca60cb141a33f1694edff315487c9d45bcd).
- The `observe` write asks validators to independently read the public [PyPI release endpoint](https://docs.pypi.org/api/json/) and agree on normalized filenames, SHA-256 digests and per-file yank flags.
- Browser and CLI use finalized `get_checkpoint`, `get_manifest`, `get_history`, and `artifact_gate` calls as applicable. The app hashes the canonical manifest and verifies the checkpoint fingerprint before matching lockfile hashes. It marks stale and unobserved pins for review, along with failed RPC reads.
- On writes, the browser checks account, network and latest sequence before signing. Activity displays pending and consensus states, final execution outcomes and explorer links. A successfully finalized write refreshes the release.
- The browser transaction adapter was exercised with a separate faucet-funded Studio Dev test account. The [idna 3.10 smoke observation](https://explorer-studio-next.genlayer.com/tx/0xae7ff24592743342dc71d5a0feb267b28c11d12cef9e1ab2b13bea01edc4ac2c) finalized successfully and advanced its checkpoint.

The supported format is exact public PyPI pins with one or more `--hash=sha256:` values. Comments, line continuations and `--require-hashes` are accepted. Environment markers, extras, version ranges, direct URLs and nested requirements are rejected. A scan covers up to 40 pins and 120 SHA-256 hashes. Every supplied hash must pass and the gate evaluates every matching filename in the consensus manifest. Use pip’s hash-checking mode to verify the bytes at installation.

## Developer setup

Use Node.js 22.12 or later.

```sh
npm ci
npm test
npm run build
npm run dev
node scripts/live-smoke.mjs
node scripts/check-lock.mjs requirements.txt 24
```

The CLI default checkpoint age is 24 hours. Pass `0` to accept any age. It writes JSON to stdout. Exit statuses are `0` for an all-pass review, `1` for blocked or unresolved pins, and `2` for invalid input. The smoke test optionally takes `--write` for a separate, faucet-funded Studio Dev test account.

## Routes

| Path | Workflow |
| --- | --- |
| `/` | Live reference release states |
| `/scan` | Import or paste a lockfile, review all pins and export JSON |
| `/release` | Inspect finalized manifest and history, evaluate artifacts, and publish observations |
| `/activity` | Track transaction hashes and final execution outcomes |
| `/guide` | Format and contract documentation |

Vercel builds the Vite app from the repository root. The SPA rewrite in `vercel.json` supports direct links. No environment variables are required.

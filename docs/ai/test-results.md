# Test results

Verification record, 2026-12-17. Docs reviewed against the code on the same date.

- Recipe: `agora-rime-prism-nextjs`
- SDK: `agora-agents` local checkout of 2.21.0 (first release with `RimePrism`), linked with `file:` because 2.21.0 is not published yet

## Automated checks

| Command | Result |
| --- | --- |
| `pnpm test` | pass (10 tests, 9 pass, 1 skipped: the dry run runs only with `DRY_RUN=1`) |
| `pnpm run verify:api` | pass |

`pnpm test` and `verify:api` mock the network. They check the `/join` request (preview URL, `agora-feature: avatar-actions`, the `mllm` body with `vendor: rime`, `turn_detection: { mode: "server_vad" }` and `parameters.mllm_direct_audio: true`), the `500` for a missing `RIME_API_KEY`, and the preview-routed stop.

## Not yet verified

- `pnpm run lint`, `pnpm run typecheck`, `pnpm run build` and the full `pnpm run verify` in this pass.
- A live session with a real Rime API key.
- `agora init --recipe agora-rime-prism-nextjs` against the recipes catalog.

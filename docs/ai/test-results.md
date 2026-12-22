# Test results

Verification record, 2026-12-17. Docs reviewed against the code on the same date.

- Recipe: `agora-rime-prism-nextjs`
- SDK: `agora-agents` local checkout of 2.21.0 (first release with `RimePrism`), linked with `file:` because 2.21.0 is not published yet
- Update, 2026-12-17: the recipe now builds against the published `agora-agents` 2.21.0 from npm (`"agora-agents": "^2.21.0"`); the installed version is 2.21.0

## Automated checks

| Command | Result |
| --- | --- |
| `pnpm run lint` (ESLint) | pass, no errors |
| `pnpm run typecheck` | pass |
| `pnpm test` | pass (10 tests, 9 pass, 1 skipped: the dry run runs only with `DRY_RUN=1`) |
| `pnpm run verify:api` | pass (8 route contract checks) |

`pnpm test` and `verify:api` mock the network. They check the `/join` request (preview URL, `agora-feature: avatar-actions`, the `mllm` body with `vendor: rime`, `turn_detection: { mode: "server_vad" }` and `parameters.mllm_direct_audio: true`), the `500` for a missing `RIME_API_KEY`, and the preview-routed stop.

## Live tests

- Start, `RUNNING` and stop with a real Rime API key against the preview endpoint: pass.
- Microphone conversation in the browser, 2026-12-17: pass.
- An earlier microphone test showed Ada repeating herself (a repetition loop). Rewriting the prompt to follow Rime's Prism prompting guide fixed it, and a retest confirmed the fix.

## Not yet verified

- `pnpm run build` and the full `pnpm run verify` in this pass.
- `agora init --recipe agora-rime-prism-nextjs` against the recipes catalog.

## 2026-12-22: move to SDK v3

The entries above were recorded against `agora-agents` 2.21.0; that version, with direct audio, is kept on the `v2` branch. This branch uses `agora-agents` `^3.0.0` (lockfile 3.0.0): each start is an ephemeral session with the `agora-feature: avatar-actions` header, stop is `client.sessions.stop` by session ID, the token route uses `generateClientToken`, and the agent uses the standard audio path because the v3 API has no direct audio field yet. `pnpm test` and `pnpm run verify:api` now assert the v3 start and stop requests.

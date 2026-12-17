# 01 Setup

> Environment setup, commands, and safe verification flow for this recipe.

## Runtime Requirements

- Node.js `>=22` (`package.json` engines field).
- `pnpm` package manager.
- Agora CLI (`agora`) for project binding and environment bootstrap.
- Agora project with Conversational AI enabled.
- A Rime API key.
- `agora-agents` 2.21.0+ (first release with `RimePrism`). Until it is published, `package.json` and `pnpm-lock.yaml` link a local SDK checkout (`file:../../../SDK_workspace/previews/rime-prism/agora-agents-ts`) that must have a built `dist/`. A fresh clone cannot `pnpm install` unless that checkout exists at that path, or until the dependency is switched to the published `agora-agents@^2.21.0`.

Install the Agora CLI from the [Agora CLI repository](https://github.com/AgoraIO-Community/cli), then verify with `agora --help`.

## Install and Bootstrap

1. Install dependencies.
2. Bind an Agora project.
3. Write `.env.local`.
4. Verify setup before running.

```bash
agora init my-rime-agent --recipe agora-rime-prism-nextjs   # clone + writes .env.local with the Agora keys
cd my-rime-agent
# add RIME_API_KEY to .env.local
pnpm install   # needs the linked SDK checkout, or the published agora-agents@^2.21.0
agora project doctor --deep
```

Manual path:

1. `git clone https://github.com/AgoraIO-Community/agora-rime-prism-nextjs` and `cd agora-rime-prism-nextjs`
2. `cp env.local.example .env.local`
3. `agora project env write .env.local` (run `agora project use <project>` first, or pass `--project <name-or-id>`), or `agora quickstart env write .`
4. Fill in `RIME_API_KEY`.
5. `pnpm install` (same SDK caveat as above).

Run `cp` first: `agora project env write` on a clone without an env file writes only the two Agora keys.

## Required Environment Variables

- `NEXT_PUBLIC_AGORA_APP_ID`: Agora project App ID.
- `NEXT_AGORA_APP_CERTIFICATE`: Agora App Certificate (server only).
- `RIME_API_KEY`: Rime API key (server only).
- `RIME_VOICE` (optional): Rime Prism voice, sent as `mllm.params.voice`; default `aurora` (server only).

A missing or blank `RIME_API_KEY` makes `POST /api/invite-agent` return `500` with `RIME_API_KEY is required: add your Rime API key to .env.local` before it calls Agora; `pnpm run doctor` also fails on it. Agent behavior defaults live in `lib/agent-config.ts`. Rime Prism is a preview model: the SDK routes every `mllm.vendor: rime` session to Agora's preview endpoint with `agora-feature: avatar-actions` automatically.

When 2.21.0 is published, change `package.json` to `"agora-agents": "^2.21.0"` and run `pnpm install`. `pnpm-workspace.yaml` already excludes `agora-agents@2.21.0` from `minimumReleaseAge`.

## Primary Commands

```bash
pnpm run dev
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run verify:api
pnpm run build
pnpm run verify
```

`DRY_RUN=1 pnpm test` prints the resolved start request (preview URL, `agora-feature` header and body, token redacted) without calling Agora.

## Verification Safety

Safe without live session:

- `pnpm run lint`
- `pnpm run typecheck`
- `pnpm test`
- `pnpm run verify:api`
- `pnpm run build`

Requires env/project binding:

- `pnpm run doctor`
- `pnpm run verify`

## Local Run Notes

- App + API routes run at `http://localhost:3000`.
- Session starts from `QuickstartPreCallCard` (`Start Conversation`): token fetch, then agent invite and RTM login/subscribe in parallel, then the conversation view mounts and joins RTC.
- If transcript or agent join fails, first run `agora project doctor --deep`.

## CI Expectations

- `.github/workflows/ci.yml` writes a stub `.env.local` (including `RIME_API_KEY`) and runs `pnpm run verify` on Node 22 and 24.
- `.github/workflows/docker.yml` builds the `Dockerfile` and smoke-tests the home page.
- Both need `agora-agents` resolvable on the runner, so switch to the published `^2.21.0` first.
- Pre-ship expectation: `pnpm run verify` passes.
- Route contract tests are executed by `scripts/verify-api-contracts.ts`.

## Troubleshooting Matrix

| Symptom | Probable Cause | First Check | Fix Path |
| --- | --- | --- | --- |
| Agent never joins | Invite route or env mismatch | `pnpm run doctor` and invite route logs | Verify the shared agent UID and invite payload |
| Transcript missing | RTM token capability missing | Token route implementation | Ensure `buildTokenWithRtm` remains unchanged |
| `verify` fails at doctor | Project not bound | `agora project use` output | Re-bind project and rewrite `.env.local` |
| Mic publishes but no agent response | Agent start failed | UI warning (`agentJoinError`) | Inspect `/api/invite-agent` response |
| Invite returns `RIME_API_KEY is required` | Key missing or blank | `.env.local` | Add `RIME_API_KEY`, restart the dev server |
| Second session fails (invite returns `500` with the upstream error, for example HTTP `429`, or the agent never joins) | One concurrent session per Rime API key | Other open sessions | End the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave, then retry |

## Local-Only vs Deploy-Specific

Local:

- Uses `.env.local` created by `agora init` or `agora project env write`.
- Uses the default Next.js Turbopack development server via `next dev`.
- Best for flow debugging and transcript behavior checks.

Vercel:

- Requires environment vars configured per environment scope.
- Keep `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` private server variables.
- Use the published `agora-agents` `^2.21.0`; the local `file:` link does not exist on the host.
- Use `pnpm run build` locally before pushing deployment changes.

## Setup Change Checklist

When setup docs/config change:

1. Update `README.md` environment/commands sections.
2. Update `env.local.example` if variable set changes.
3. Update `docs/ai/L1/01_setup.md` and `L0_repo_card.md` `Last Reviewed`.
4. Run at least `pnpm run typecheck` and `pnpm run verify:api`.

## Related Deep Dives

- [conversation_lifecycle.md](L2/conversation_lifecycle.md) — Full start/join/teardown sequence.
- [transcript_pipeline.md](L2/transcript_pipeline.md) — RTM transcript/event pipeline internals.

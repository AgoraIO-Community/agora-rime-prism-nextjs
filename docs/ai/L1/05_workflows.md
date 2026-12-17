# 05 Workflows

> Repeatable task recipes for common recipe changes and validation loops.

## Run Locally

1. `agora init my-rime-agent --recipe agora-rime-prism-nextjs` (or clone the repo, `cp env.local.example .env.local`, then `agora project env write .env.local` or `agora quickstart env write .`)
2. Add `RIME_API_KEY` to `.env.local`
3. `pnpm install` (needs the linked local SDK checkout until you switch to the published `agora-agents@^2.21.0`; see "Switch to the Published SDK" below)
4. `pnpm run doctor`
5. `pnpm run dev`

If start fails, run `agora project doctor --deep`.

## Change Agent Behavior

Target files: `lib/agent-config.ts` and `lib/agent.ts`.

Typical edits:

- System prompt (`ADA_PROMPT` in `lib/agent-config.ts`).
- Greeting (`GREETING` in `lib/agent-config.ts`).
- Default voice (`DEFAULT_RIME_VOICE`, or set `RIME_VOICE`).
- `RimePrism` options and `parameters` (`lib/agent.ts`).
- Shared agent UID (`DEFAULT_AGENT_UID` in `lib/agora.ts`).
- Pre-call openers (`OPENERS` in `components/QuickstartPreCallCard.tsx`).

Prism has no tools or live data; keep the Ada persona, the speech rules at the top, the rule against re-introducing herself or repeating answers, no quoted phrases (Prism tends to repeat any phrase quoted in its instructions), and the instruction to decline lookups such as the weather (`lib/agent-config.test.ts` checks for it).

Validation path:

1. `pnpm run lint`
2. `pnpm run typecheck`
3. `pnpm test` (and `DRY_RUN=1 pnpm test` to inspect the start request)
4. `pnpm run verify:api`
5. `pnpm run build`

## Change Token or Session Bootstrap

Token behavior:

- Edit `app/api/generate-agora-token/route.ts`.
- Preserve RTM-capable token generation.

Bootstrap behavior:

- Edit `components/LandingPage.tsx`.
- Keep invite + RTM setup parallelized before conversation mount.

## Change Transcript Rendering

1. Update transforms in `lib/conversation.ts`.
2. Update wiring in `components/ConversationComponent.tsx`.
3. Ensure `IN_PROGRESS` is separated from history, `INTERRUPTED` retained in history.
4. Re-check [transcript_pipeline.md](L2/transcript_pipeline.md) for consistency.

## Ship-Readiness Workflow

1. Run `pnpm run verify`.
2. Confirm docs alignment (`README`, guides, `AGENTS`, `docs/ai`).
3. Use conventional commit and branch naming.

## Progressive Disclosure Doc Workflow

- `generate docs`: create `docs/ai/` tree when absent.
- `update docs`: refresh after workflow/interface/security changes.
- `test docs`: execute question-based validation and write `docs/ai/test-results.md`.
- `fix docs`: close findings from `docs/ai/test-results.md` or a docs review.

## Workflow: Implement a Baseline Recipe Repo

1. Treat this repo as the reference implementation of the Rime Prism recipe.
2. Do not recreate Agora ConvoAI integration from memory.
3. Follow [from_scratch_bootstrap.md](L2/from_scratch_bootstrap.md) for the implementation map and checklist.
4. Preserve the recipe invariants in `docs/ai/RECIPE.md`.
5. Run the verification commands before publishing a derivative.

## Workflow: Add a New API Route

1. Add route under `app/api/<route-name>/route.ts`.
2. Define payload types in `types/conversation.ts` if shared with client.
3. Add/update contract verification in `scripts/verify-api-contracts.ts`.
4. Run `pnpm run verify:api` and `pnpm run typecheck`.
5. Update `README.md` and `docs/ai/L1/06_interfaces.md`.

## Workflow: Modify Transcript UX

1. Update transforms in `lib/conversation.ts`.
2. Update render usage in transcript/layout components.
3. Validate edge states (`IN_PROGRESS`, `INTERRUPTED`, empty history).
4. Reconcile guidance in [transcript_pipeline.md](L2/transcript_pipeline.md).
5. Run `pnpm run lint` and `pnpm run build`.

## Workflow: Change the Rime Voice

1. Set `RIME_VOICE` in `.env.local` (unset or blank uses `aurora`). It is sent as `mllm.params.voice`.
2. To change the prompt or greeting, edit `lib/agent-config.ts`. To change `RimePrism` options, edit `lib/agent.ts`. `RimePrism` sends `vendor: rime` and defaults the Prism URL and `turn_detection: { mode: "server_vad" }`.
3. If you change the default voice or the body, update `lib/agent.test.ts` and `scripts/verify-api-contracts.ts`.
4. Re-run `pnpm run verify` before shipping.

## Workflow: Switch to the Published SDK

1. When `agora-agents` 2.21.0 is published, change `package.json` from the `file:` link to `"agora-agents": "^2.21.0"`.
2. Run `pnpm install` to refresh the lockfile. `pnpm-workspace.yaml` already excludes `agora-agents@2.21.0` from `minimumReleaseAge`.
3. Run `pnpm run verify`. The `Dockerfile` and CI need this switch before they can install.

## Workflow: Docs Refresh After Runtime Changes

1. Update L1 files matching changed subsystem.
2. Update or add L2 deep dives if L1 explanation exceeds concise bounds.
3. Bump `Last Reviewed` in `L0_repo_card.md`.
4. Re-run docs test and append retest notes for any fixes.

## Related Deep Dives

- [conversation_lifecycle.md](L2/conversation_lifecycle.md) — Full runtime sequence for bootstrap and teardown tasks.
- [from_scratch_bootstrap.md](L2/from_scratch_bootstrap.md) — Baseline implementation checklist for recipe consumers.
- [transcript_pipeline.md](L2/transcript_pipeline.md) — Required checks when editing transcript flow.

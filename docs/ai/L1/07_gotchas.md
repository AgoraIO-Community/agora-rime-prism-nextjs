# 07 Gotchas

> High-impact pitfalls that regularly break session startup, transcript rendering, or lifecycle cleanup.

## Critical Runtime Pitfalls

- Using RTC-only token generation breaks RTM login and transcript/state events.
- Removing `isReady` guard can trigger StrictMode double-initialization and duplicate/missing tracks.
- Manual `client.leave()` conflicts with `useJoin` cleanup contract.
- Manual `localMicrophoneTrack.close()` conflicts with hook-owned lifecycle.

## Transcript Pitfalls

- Not remapping toolkit `uid="0"` causes user turns to render as agent turns.
- Dropping `INTERRUPTED` from message history can leave `messageList` empty, so an interrupted first agent turn is never shown.
- Skipping punctuation/timestamp normalization creates inconsistent transcript readability and issue time ordering.

## Agent Startup Pitfalls

- Missing `NEXT_PUBLIC_AGORA_APP_ID`/`NEXT_AGORA_APP_CERTIFICATE` yields hard 500s on token/invite/stop routes.
- Missing or blank `RIME_API_KEY` yields a 500 on the invite route: `RIME_API_KEY is required: add your Rime API key to .env.local`.
- One concurrent session per Rime API key. A second start can be rejected (for example with HTTP `429`; the invite route returns it as `500` with the upstream error message), or the agent never joins. End the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave, then retry.
- This version needs `agora-agents` v3 (`agora-agents@3`; a bare `npm install agora-agents` still gets 2.x while 3.0.0 is on the `next` dist-tag).
- Rime Prism is an Early Access (EAP) provider. Each start is an ephemeral session (`POST /v1/projects/{appid}/sessions/ephemeral`) and the SDK adds `agora-feature: avatar-actions`; do not add headers or URLs by hand. EAP providers cannot be saved as reusable agents.
- A `400` or `403` from Agora on start points at the project not being entitled to the Rime Prism EAP feature. A `400` from `/api/invite-agent` can also be input the route or SDK rejected (channel over 64 bytes, `requester_id` over 2147483647, `V3ValidationError`).
- No direct audio: the v2 version sent `parameters.mllm_direct_audio`, but the v3 API has no field for it yet, so this version uses the standard audio path. The `v2` branch keeps direct audio.
- The prompt and greeting are `instructions` and `greeting` on the `Agent`, not `RimePrism` options. Keep angle brackets out of `instructions`; `verify:api` rejects them.
- Stop takes the session ID returned as `agent_id`; `client.sessions.stop` needs no feature header.
- Changing the agent UID outside `lib/agora.ts` can desynchronize the browser and invite route.
- RTM subscription failures may only surface through SAL status or raw signaling fallback events.

## Conversation Behavior

- Server VAD ends the caller's turn at short pauses; a long mid-sentence pause can make Prism answer early.
- Short backchannels such as "mm-hm" do not cut the agent's reply; a clear interruption such as "wait, stop" does.
- Prism has no tools or live data, so it declines weather, news, prices and today's date. This is expected, not a bug.
- The `ttfb` metric is agent-internal and can read a few milliseconds. Never present it as end-to-end latency.
- Prism tends to repeat phrases quoted in its instructions. Describe behaviour in `ADA_PROMPT` instead of quoting lines, and keep the rules against re-introducing herself or repeating earlier answers (an earlier prompt caused a repetition loop).

## Frontend Lifecycle Pitfalls

- Initializing toolkit before `joinSuccess` often causes missing subscriptions.
- Tying mic track creation directly to mute state can break visualizer audio graph.
- Muting must send silence first (`MUTE_RELEASE_DELAY_MS`, 1.5 s) so the server VAD hears the turn end.
- Failing to teardown RTM client on session end leaks subscriptions and stale events.

## Docs/Process Pitfalls

- Changing `components/`, `app/api/` or `lib/` without syncing README/AGENTS leads to stale operator guidance.
- Updating workflows/contracts without updating `docs/ai/L1` and L0 `Last Reviewed` breaks progressive disclosure trust.
- Base recipe contracts also require `docs/ai/RECIPE.md` updates when extension points, invariants, or stable APIs change.

## Fast Triage Checklist

1. Run `agora project doctor --deep`.
2. Verify token route still uses `generateClientToken`.
3. Check `uid="0"` remap path.
4. Check `isReady` guard and hook ownership constraints.
5. Inspect connection issues panel for RTM/SAL/agent error signals.

## Frequent Regression Patterns

- Refactoring token route and accidentally removing RTM capability.
- Simplifying transcript list logic and unintentionally dropping interrupted turns.
- Moving toolkit init into mount-only effect and reintroducing StrictMode double-init.
- Replacing `useRef` RTC client storage with recreated client object per render.

## Symptom-to-File Debug Guide

| Symptom | First Files to Inspect |
| --- | --- |
| RTM login fails | `app/api/generate-agora-token/route.ts`, `components/LandingPage.tsx` |
| Agent starts but no transcript | `components/ConversationComponent.tsx`, `lib/conversation.ts` |
| Conversation hangs on end | `components/LandingPage.tsx`, `app/api/stop-conversation/route.ts` |
| Metrics panel empty | `components/ConversationComponent.tsx`, `components/QuickstartPipelineMetrics.tsx` |
| Invite returns 500 | `lib/agent-config.ts` (`rimeConfigFromEnv`), `.env.local` |
| Stop fails or agent keeps running | `app/api/stop-conversation/route.ts` (`client.sessions.stop`) |

## Sandbox and Local Dev Caveats

- `pnpm run dev` can fail in restricted environments due to port/process limits.
- Route contract checks are better suited for restricted CI/sandbox contexts.
- Some failures are environment-binding issues, not code regressions.

## Pre-merge Gotcha Checklist

- Confirm no manual `leave()` or `close()` lifecycle calls were introduced.
- Confirm transcript mapping still remaps sentinel local UID.
- Confirm token renewal still returns both RTC and RTM tokens.
- Confirm docs were updated when workflow/interface behavior changed.

## Incident Learning Notes

- Connection issue deduplication intentionally uses a small time window to avoid noisy cascades.
- Invite failures are intentionally non-fatal to allow UI fallback state visibility.
- Raw RTM fallback parsing exists because higher-level hooks may miss some signaling payloads in edge conditions.

## Toolkit 2.10.0 Migration

Pass `rtmEngine` directly to `AgoraVoiceAI.init`; the nested `rtmConfig` is no longer supported. UIKit 1.1.0 declares an optional Toolkit ^1.2.0 peer, while this workspace resolves Toolkit 2.10.0. Validate transcript, agent state, metrics, and teardown in a real call before shipping.

## Related Deep Dives

- [conversation_lifecycle.md](L2/conversation_lifecycle.md) — Start/stop race and lifecycle ownership details.
- [transcript_pipeline.md](L2/transcript_pipeline.md) — Transcript edge cases and failure surfaces.

# 02 Architecture

> Runtime architecture for browser RTC/RTM, Next.js route handlers, and Agora managed agent session.

## High-Level Shape

- Next.js App Router frontend and API routes in one deployable app.
- Browser joins Agora RTC channel and uses RTM for transcript/state/metrics/errors.
- Server-side routes mint token and call Agora Agent Server SDK.
- Agent runs a Rime Prism speech-to-speech MLLM in Agora cloud as an ephemeral v3 session (Early Access provider, `agora-feature: avatar-actions`), with server VAD turn detection and the standard audio path (no direct audio in v3; the `v2` branch keeps it). There is no separate ASR, LLM or TTS stage.

## Component Graph

```text
Browser UI (LandingPage + ConversationComponent)
  -> GET /api/generate-agora-token
  -> in parallel: POST /api/invite-agent | RTM login + subscribe
  -> RTC join/publish mic (after the conversation view mounts)
  -> AgoraVoiceAI events (after RTC join)
  -> POST /api/stop-conversation

Next.js API routes
  -> agora-agents generateClientToken (RTC + RTM token)
  -> lib/agent-config.ts (rimeConfigFromEnv, ADA_PROMPT, GREETING)
  -> lib/agent.ts (buildRimePrismAgent: Agent + RimePrism)
  -> agora-agents (start ephemeral session; sessions.stop by session ID)

Agora Cloud
  -> Agent session (Rime Prism MLLM, vendor rime, ephemeral EAP session)
  -> RTM payloads (transcript, state, metrics, error)
```

## Start Sequence

1. UI fetches RTC+RTM token and channel.
2. UI invites agent and initializes RTM in parallel.
3. UI mounts conversation view.
4. `useJoin` connects RTC once `isReady` guard passes.
5. `AgoraVoiceAI.init()` subscribes transcript/state/metrics streams.

## End Sequence

1. UI calls `/api/stop-conversation` with `agent_id` (the session ID) if present.
2. UI logs out RTM client.
3. RTC hook ownership handles leave/unpublish cleanup.
4. Component state resets to pre-call shell.

## Core State Domains

- Session bootstrap: `LandingPage` (`agoraData`, `rtmClient`, loading/error flags).
- RTC transport and mic: `ConversationComponent` + `agora-rtc-react` hooks.
- Transcript + agent state: `AgoraVoiceAI` events mapped through `lib/conversation.ts`.
- Metrics and connection issues: `AGENT_METRICS`, `MESSAGE_ERROR`, `AGENT_ERROR`, `MESSAGE_SAL_STATUS`, RTM fallback parsing.

## External Dependencies

- `agora-rtc-react` / `agora-rtc-sdk-ng` for media transport.
- `agora-rtm` for data channel.
- `agora-agent-client-toolkit` and `agora-agent-uikit` for conversation logic/UI.
- `agora-agents` v3 for agent session lifecycle (`RimePrism`, ephemeral EAP sessions) and the client token.
- Rime Prism (`wss://prism.api.rime.ai/v1/realtime`), reached by the agent in Agora cloud with `RIME_API_KEY`.

## Deployment Modes

- Local development via `pnpm run dev`.
- Vercel deployment as single Next.js app with server env vars.

## Data and Control Boundaries

- Browser never sees the app certificate; only receives signed short-lived tokens.
- Agent lifecycle control (`start`, `stop`) is server-routed.
- Transcript/state/metrics are data-plane RTM events from agent to browser.
- UI control-plane actions (start/end, renew) originate in `LandingPage`.

## Internal Interfaces Between Components

`LandingPage` -> `ConversationComponent` props:

- `agoraData` (`token`, `uid`, `channel`, optional `agentId`)
- `rtmClient` (already logged-in and subscribed)
- `onTokenWillExpire(uid)` callback for dual-token renewal
- `onEndConversation()` callback for teardown and route stop call

`ConversationComponent` -> child UI components:

- normalized transcript items and current in-progress turn
- agent visualizer state derived from transport + semantic state
- connection issue list and derived severity
- recent metric window for the Rime Prism `TTFB` chip (agent-internal, not end-to-end latency)

## Why the App Router Structure Matters

- API handlers under `app/api` co-deploy with UI and share env management.
- Client components isolate browser-only SDK usage via dynamic import and `ssr: false`.
- This avoids SSR-side access to WebRTC-dependent modules.

## Change Impact Hints

- Changes to token or invite routes affect both startup and renewal paths.
- Changes to transcript mapping can break both transcript panel and visualizer semantics.
- Changes to RTM setup in `LandingPage` affect toolkit subscription readiness.
- Changes to `lib/agent.ts` change the start request body; keep `scripts/verify-api-contracts.ts` and `lib/agent.test.ts` in step.
- Stop uses the session ID returned as `agent_id` (`client.sessions.stop({ agentSessionId: agent_id })`); it needs no feature header.

## Related Deep Dives

- [conversation_lifecycle.md](L2/conversation_lifecycle.md) — Detailed bootstrapping and teardown timeline.
- [transcript_pipeline.md](L2/transcript_pipeline.md) — Event mapping, UID remap, in-progress/completed segmentation.

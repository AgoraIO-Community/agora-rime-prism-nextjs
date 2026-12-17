# 06 Interfaces

> Contracts at repo boundaries: API routes, env vars, runtime events, and shared TypeScript payloads.

## HTTP Route Contracts

### `GET /api/generate-agora-token`

Query params:

- `uid` optional; invalid/zero resolves to random RTM-safe UID.
- `channel` optional; defaults to generated `ai-conversation-<ts>-<rand>`.

Success response:

```json
{ "token": "...", "uid": "1234", "channel": "ai-conversation-..." }
```

Failure response: `{ "error": string, "details"?: string }` with `500`.

### `POST /api/invite-agent`

Body (`ClientStartRequest`):

```json
{ "requester_id": "1234", "channel_name": "ai-conversation-..." }
```

Success (`AgentResponse`):

```json
{ "agent_id": "...", "create_ts": 1710000000, "state": "RUNNING" }
```

Validation failures return `400`; server failures return `500` with `{ "error": string }`. A missing or blank `RIME_API_KEY` returns `500` with `{ "error": "RIME_API_KEY is required: add your Rime API key to .env.local" }` before Agora is called.

Agent start (`/join`, sent by the SDK): preview endpoint with `agora-feature: avatar-actions`, and `properties.mllm`:

```json
{
  "vendor": "rime",
  "url": "wss://prism.api.rime.ai/v1/realtime",
  "api_key": "<RIME_API_KEY>",
  "params": { "voice": "aurora" },
  "turn_detection": { "mode": "server_vad" },
  "messages": [{ "role": "system", "content": "<EMMA_PROMPT>" }],
  "greeting_message": "<GREETING>"
}
```

`properties.parameters` includes `data_channel: "rtm"`, `enable_error_message: true`, `enable_metrics: true` and `mllm_direct_audio: true`. No `asr`, `llm` or `tts` is sent.

### `POST /api/stop-conversation`

Body (`StopConversationRequest`): `{ "agent_id": "..." }`.

Responses:

- `{ "success": true }`
- `{ "success": true, "state": "already-stopping" }` for idempotent stop state
- `{ "error": string }` on failure

The route stops through `createPreviewRoute(client, [PreviewFeatures.RimePrism])` with `Authorization: agora token=<ConvoAI token>`, so the request goes to the preview endpoint with `agora-feature: avatar-actions`.

## Event/Data Interfaces

- RTM transcript/state/metrics/errors consumed through `AgoraVoiceAI` event emitter.
- Raw RTM `message` event parsed as fallback for `message.error` and `message.sal_status` payloads.
- `AGENT_METRICS` payloads displayed by `QuickstartPipelineMetrics`. Prism reports `ttfb` (module `mllm`), measured inside the agent; it is shown as `TTFB`, never as latency.

## Environment Contract

Required:

- `NEXT_PUBLIC_AGORA_APP_ID`
- `NEXT_AGORA_APP_CERTIFICATE`
- `RIME_API_KEY` (server only)

Optional (server only): `RIME_VOICE` (default `aurora`).

This is the complete `.env.local` contract.

## Test Coverage for Interfaces

- `scripts/verify-api-contracts.ts` asserts token generation, input validation, the missing-`RIME_API_KEY` 500 (no `/join` call), the Rime Prism `/join` URL, header and body, and the preview-routed stop.
- `lib/agent.test.ts` checks the start body against the real SDK; `lib/agent-config.test.ts` and `lib/metric-labels.test.ts` cover env parsing, the prompt and metric labels.

## Shared Client-Side Interfaces

From `types/conversation.ts` (high-use):

- `AgoraTokenData`: token bootstrap payload consumed by `LandingPage`.
- `AgoraRenewalTokens`: renewal callback result (`rtcToken`, `rtmToken`).
- `ConversationComponentProps`: runtime dependencies for in-call component.

## Interface Invariants

- Token payload must always include `token`, `uid`, `channel`.
- Invite route requires both `requester_id` and `channel_name`.
- Stop route requires `agent_id`; missing should never be tolerated silently.
- Token route should always return UID as string for downstream compatibility.

## Event Interface Notes

- Metrics stream entries are append-only in component state, capped to recent window.
- Connection issue records carry `source`, `agentUserId`, code/message, timestamp.
- SAL and signaling fallback payloads are parsed defensively because message schema can vary.

## Backward Compatibility Guidance

- If route response shape changes, update both client consumers and contract tests in same change.
- If adding fields, keep existing fields stable to avoid breaking consumers.
- Reflect interface changes in README and L1 docs to keep sample copyable.

## Related Deep Dives

- [conversation_lifecycle.md](L2/conversation_lifecycle.md) — How route contracts are used in sequence.
- [transcript_pipeline.md](L2/transcript_pipeline.md) — Event-level contract mapping.

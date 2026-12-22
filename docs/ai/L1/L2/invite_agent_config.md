> **When to Read This:** Load this document when you are changing the agent's prompt, greeting, voice, or Rime Prism options.

# Invite Agent Config

## Where It Lives

The agent configuration is split across three files:

- `lib/agent-config.ts`: pure config with no SDK or network calls (unit-tested in `lib/agent-config.test.ts`). `rimeConfigFromEnv`, `DEFAULT_RIME_VOICE`, `ADA_PROMPT`, `GREETING`.
- `lib/agent.ts`: `buildRimePrismAgent(client, rime)`, which builds the `Agent` with the `RimePrism` MLLM (start body checked in `lib/agent.test.ts`).
- `app/api/invite-agent/route.ts`: receives `{ requester_id, channel_name }` from `LandingPage`, reads env, creates the `AgoraClient`, calls `buildRimePrismAgent`, and starts an ephemeral session bound to the requester's RTC channel.

## Config Values

| Name | Default | Purpose |
| --- | --- | --- |
| `ADA_PROMPT` | Instructions for "Ada", an agentic developer advocate from Agora | System prompt, passed as `instructions` on the `Agent` (`agent.instructions`). |
| `GREETING` | `Hi there! I'm Ada from Agora. What would you like to know about building voice agents?` | Spoken on session start, passed as `greeting` on the `Agent` (`agent.greeting`). |
| `DEFAULT_RIME_VOICE` | `aurora` | Voice when `RIME_VOICE` is unset or blank. |
| `RIME_API_KEY` | none (required) | Rime API key, sent as `mllm.credential: { mode: "byok", fields: { api_key } }`. |
| `RIME_VOICE` | `aurora` | Sent as `mllm.params.voice`. |

`rimeConfigFromEnv(process.env)` trims both values. A missing or blank `RIME_API_KEY` throws `RIME_API_KEY is required: add your Rime API key to .env.local`; the route catches it and returns `500` with that message before calling Agora.

## The Agent Builder Chain

`AgoraClient` is constructed in the route; it carries the credentials for all API calls and talks to the global host, `https://agents.api.agora.io`. There is no region setting.

```ts
// app/api/invite-agent/route.ts
const rime = rimeConfigFromEnv(process.env);
// ...
const client = new AgoraClient({ appId, appCertificate });
const agent = buildRimePrismAgent(client, rime);
```

```ts
// lib/agent.ts
export function buildRimePrismAgent(client: AgoraClient, rime: RimeConfig): Agent {
  return new Agent({
    client,
    instructions: ADA_PROMPT,
    greeting: GREETING,
  }).withMllm(
    new RimePrism({
      apiKey: rime.apiKey,
      voice: rime.voice,
    }),
  );
}
```

The prompt and greeting are set on the `Agent`, not the MLLM. `RimePrism` sends `vendor: rime`, fills in the Prism URL (`wss://prism.api.rime.ai/v1/realtime`) and defaults turn detection to server_vad. The resulting `agent` part of the start body:

```json
{
  "instructions": "<ADA_PROMPT>",
  "greeting": { "mode": "text", "text": "<GREETING>" },
  "pipeline": {
    "mode": "realtime",
    "mllm": {
      "vendor": "rime",
      "url": "wss://prism.api.rime.ai/v1/realtime",
      "credential": { "mode": "byok", "fields": { "api_key": "<RIME_API_KEY>" } },
      "params": { "voice": "aurora" }
    },
    "turn_detection": { "type": "server_vad" }
  }
}
```

No STT, LLM or TTS stage is sent. Keep angle brackets out of `ADA_PROMPT`; `verify:api` rejects them. Run `DRY_RUN=1 pnpm test` to print the full resolved request.

## Early Access Session

Rime Prism is an Early Access (EAP) provider. The SDK detects it and runs each start as an ephemeral session, `POST /v1/projects/{appid}/sessions/ephemeral`, with `agora-feature: avatar-actions`; the route sets no host or header. EAP providers run as ephemeral sessions only; the SDK rejects saving them as reusable agents. `/api/stop-conversation` stops the session by ID with `client.sessions.stop({ agentSessionId: agent_id })`, which needs no feature header. A `400` or `403` from Agora on start points at the project not being entitled to the feature.

## Audio Path

This version uses Agora's standard audio path. The SDK v2 version sent `parameters.mllm_direct_audio: true`, which streams the caller's audio straight to Prism; the v3 API has no field for it yet. The `v2` branch keeps direct audio.

## Session Options

`agent.createSession` takes the session options object. `session.start()` is called separately and returns the session ID.

```ts
// remoteUids restricts the agent to only process audio from this user
const session = agent.createSession({
  channel: channel_name,
  agentUid,
  remoteUids: [requester_id],
  idleTimeout: 30,
  maxDuration: 3600, // hard stop after one hour (seconds)
  audioScenario: 'chorus', // web client → ultra-low-latency chorus profile
  debug: false, // enable debug to show restful API calls in the console
});

// start() returns the session ID, which the stop route needs.
const sessionId = await session.start();
```

| Option | Effect |
| --- | --- |
| `channel` | The RTC channel name the agent joins. |
| `agentUid` | The UID the agent occupies in the channel, shared through `lib/agora.ts`. |
| `remoteUids` | Restricts the agent to the requester's UID. |
| `idleTimeout` | How long (30 seconds here) the agent stays in the channel after the caller(s) in `remoteUids` leave (`lifecycle.idle_timeout_ms`). |
| `maxDuration` | Hard ceiling on session length in seconds (`lifecycle.max_duration_ms`), mirrors the 1-hour RTC token. |
| `audioScenario` | `'chorus'` for the web client (`transport.audio_scenario`). |
| `debug` | Logs Agora REST API calls to the console when `true`. |

## Editing Each Surface

### Change the prompt

Edit `ADA_PROMPT` in `lib/agent-config.ts`. The prompt follows Rime's [Prism prompting guide](https://docs.rime.ai/docs/prism/prompting):

- Speech rules come first: plain conversational sentences, no markdown, lists or symbols, and short replies.
- Behaviour is described, not quoted: Prism tends to repeat phrases that appear in quotes in its instructions (`lib/agent-config.test.ts` rejects double quotes in the prompt).
- Ada does not re-introduce herself or repeat earlier answers, answers briefly when the caller only reacts, and explains the demo setup whenever the caller asks about it, without volunteering it otherwise.

Prism has no tools, internet access or live data; keep the instruction to decline lookups such as the weather and offer to talk about Agora voice agents (`lib/agent-config.test.ts` checks for it).

### Change the greeting

Edit `GREETING` in `lib/agent-config.ts`.

### Change the voice

Set `RIME_VOICE` in `.env.local`, or change `DEFAULT_RIME_VOICE`. If you change the default, update `lib/agent-config.test.ts`, `lib/agent.test.ts` and `scripts/verify-api-contracts.ts`, which expect `aurora`.

### Change the openers

The pre-call card's "Try saying" list is `OPENERS` in `components/QuickstartPreCallCard.tsx`. Keep them as questions about Agora voice agents, not lookups.

## Response Contract

On success the route returns `AgentResponse`:

```json
{
  "agent_id": "string",
  "create_ts": 1700000000,
  "state": "starting"
}
```

`agent_id` is the v3 session ID returned by `session.start()`, and `state` is `session.status`. `agent_id` is what `LandingPage` later passes to `/api/stop-conversation`.

The route returns `400` for missing fields, a `channel_name` over 64 bytes, a `requester_id` over 2147483647, or an SDK `V3ValidationError`.

## Verification

`scripts/verify-api-contracts.ts` mocks `fetch` and asserts:

- Missing `channel_name` or `requester_id` -> `400`; over-limit channel or `requester_id` -> `400` with no request sent.
- Success -> `200` with the session ID as `agent_id` and `session.status` as `state`, from a single start request.
- The start goes to `POST https://agents.api.agora.io/v1/projects/{appid}/sessions/ephemeral` with `agora-feature: avatar-actions`, has `pipeline.mode: realtime` with no STT/LLM/TTS, the `mllm` body above, `pipeline.turn_detection: { type: "server_vad" }`, `lifecycle` (30000 / 3600000 ms), `transport` (shared agent UID, `subscribe_uids: [requester_id]`, `audio_scenario: chorus`), no v2 fields and no angle brackets in `instructions`.

`lib/agent.test.ts` checks the same start body and the `:stop` URL against the real SDK, and `lib/agent-config.test.ts` checks that a blank `RIME_API_KEY` throws.

After editing these files, run:

```bash
pnpm test
pnpm run verify:api
pnpm run typecheck
```

## Failure Modes

| Symptom | Cause |
| --- | --- |
| `400 channel_name and requester_id are required` | Browser sent an empty body or wrong field names. |
| `500 RIME_API_KEY is required: ...` | `RIME_API_KEY` missing or blank in env. |
| `500 Missing required environment variable: ...` | `NEXT_PUBLIC_AGORA_APP_ID` or `NEXT_AGORA_APP_CERTIFICATE` missing. |
| Second session fails (`500` with the upstream error, for example HTTP `429`, or the agent never joins) | One concurrent session per Rime API key; end the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave. |
| Agent joins but never speaks | Invalid `RIME_API_KEY` or unknown `RIME_VOICE`. |
| Agent answers before the caller finishes | Server VAD ends the turn at short pauses. |
| Agent state stuck on `IDLE` | RTM client not subscribed yet. |
| `400` or `403` from Agora on start | Project not entitled to the Rime Prism Early Access feature. |
| `verify:api` fails on the route | Body or required field changed without updating the harness. |

## See Also

- [Back to Workflows](../05_workflows.md)
- [Back to Interfaces](../06_interfaces.md)
- [Token Model](token_model.md)

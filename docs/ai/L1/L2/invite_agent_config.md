> **When to Read This:** Load this document when you are changing the agent's prompt, greeting, voice, or Rime Prism options.

# Invite Agent Config

## Where It Lives

The agent configuration is split across three files:

- `lib/agent-config.ts`: pure config with no SDK or network calls (unit-tested in `lib/agent-config.test.ts`). `rimeConfigFromEnv`, `DEFAULT_RIME_VOICE`, `ADA_PROMPT`, `GREETING`.
- `lib/agent.ts`: `buildRimePrismAgent(client, rime)`, which builds the `Agent` with the `RimePrism` MLLM (start body checked in `lib/agent.test.ts`).
- `app/api/invite-agent/route.ts`: receives `{ requester_id, channel_name }` from `LandingPage`, reads env, creates the `AgoraClient`, calls `buildRimePrismAgent`, and starts a session bound to the requester's RTC channel.

## Config Values

| Name | Default | Purpose |
| --- | --- | --- |
| `ADA_PROMPT` | Instructions for "Ada", an agentic developer advocate from Agora | System prompt, sent as the first `mllm.messages` entry. |
| `GREETING` | `Hi there! I'm Ada from Agora. What would you like to know about building voice agents?` | Spoken on session start (`mllm.greeting_message`). |
| `DEFAULT_RIME_VOICE` | `aurora` | Voice when `RIME_VOICE` is unset or blank. |
| `RIME_API_KEY` | none (required) | Rime API key, sent as `mllm.api_key`. |
| `RIME_VOICE` | `aurora` | Sent as `mllm.params.voice`. |

`rimeConfigFromEnv(process.env)` trims both values. A missing or blank `RIME_API_KEY` throws `RIME_API_KEY is required: add your Rime API key to .env.local`; the route catches it and returns `500` with that message before calling Agora.

## The Agent Builder Chain

`AgoraClient` is constructed in the route first; it carries the region and credentials for all API calls. `area` belongs here, not on the session.

```ts
// app/api/invite-agent/route.ts
const client = new AgoraClient({ area: Area.US, appId, appCertificate });
const rime = rimeConfigFromEnv(process.env);
const agent = buildRimePrismAgent(client, rime);
```

```ts
// lib/agent.ts
export function buildRimePrismAgent(client: AgoraClient, rime: RimeConfig): Agent {
  return new Agent({
    client,
    advancedFeatures: { enable_rtm: true },
    parameters: {
      data_channel: 'rtm',
      enable_error_message: true,
      enable_metrics: true,
      mllm_direct_audio: true,
    },
  }).withMllm(
    new RimePrism({
      apiKey: rime.apiKey,
      voice: rime.voice,
      instructions: ADA_PROMPT,
      greetingMessage: GREETING,
    }),
  );
}
```

The prompt and greeting are set on the MLLM, not the `Agent`. `RimePrism` sends `vendor: rime`, fills in the Prism URL (`wss://prism.api.rime.ai/v1/realtime`) and defaults turn detection to `{ mode: "server_vad" }`. The resulting `properties.mllm`:

```json
{
  "vendor": "rime",
  "url": "wss://prism.api.rime.ai/v1/realtime",
  "api_key": "<RIME_API_KEY>",
  "params": { "voice": "aurora" },
  "turn_detection": { "mode": "server_vad" },
  "messages": [{ "role": "system", "content": "<ADA_PROMPT>" }],
  "greeting_message": "<GREETING>"
}
```

No `asr`, `llm` or `tts` is sent. Run `DRY_RUN=1 pnpm test` to print the full resolved request.

## Preview Routing

Rime Prism is a preview model. The SDK routes every session whose `mllm.vendor` is `rime` to Agora's preview endpoint with `agora-feature: avatar-actions` (`PreviewFeatures.RimePrism`) automatically; the route sets no host or header. `/api/stop-conversation` stops the agent with `createPreviewRoute(client, [PreviewFeatures.RimePrism])` and a ConvoAI token, because `client.stopAgent` targets production. Rime TTS (`tts.vendor: rime`) is unrelated and stays on production.

## Direct Audio

`parameters.mllm_direct_audio: true` sends the caller's audio straight to Prism instead of through Agora's audio pipeline. In our tests it cut about 250–300 ms from the time between the end of the caller's speech and the agent's first audio. Requirements: `turn_detection.mode` `server_vad`, mono audio, SAL (selective attention locking) off, and no SIP or telephony; this session meets them. It is fixed when the agent starts and an update call cannot change it. The SDK never turns it on by itself.

## Session Options

`agent.createSession` takes the session options object. `session.start()` is called separately and returns the `agentId`.

```ts
const session = agent.createSession({
  channel: channel_name,
  agentUid,
  remoteUids: [requester_id],
  enableStringUid: false,
  idleTimeout: 30,
  expiresIn: ExpiresIn.hours(1),
  debug: false,
});
const agentId = await session.start();
```

| Option | Effect |
| --- | --- |
| `channel` | The RTC channel name the agent joins. |
| `agentUid` | The UID the agent occupies in the channel, shared through `lib/agora.ts`. |
| `remoteUids` | Restricts the agent to the requester's UID. |
| `enableStringUid` | `false`: numeric UIDs. |
| `idleTimeout` | How long (30 seconds here) the agent stays in the channel after the caller(s) in `remoteUids` leave. |
| `expiresIn` | Hard ceiling on session length, mirrors the 1-hour RTC token. |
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
  "state": "RUNNING"
}
```

`agent_id` is what `LandingPage` later passes to `/api/stop-conversation`.

## Verification

`scripts/verify-api-contracts.ts` asserts:

- Missing `channel_name` or `requester_id` -> `400`.
- Mocked `createSession` -> `200` with `agent_id`, `state: RUNNING`, the shared agent UID and `remoteUids: [requester_id]`.
- Mocked `fetch`: `/join` goes to the preview host with `agora-feature: avatar-actions`, has no `asr`/`llm`/`tts`, sets `enable_rtm` and `mllm_direct_audio`, and the `mllm` body matches the shape above.
- Blank `RIME_API_KEY` -> `500` with the message, and no `/join` call.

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
| Agent state stuck on `IDLE` | `enable_rtm: true` missing or RTM client not subscribed yet. |
| `verify:api` fails on the route | Body or required field changed without updating the harness. |

## See Also

- [Back to Workflows](../05_workflows.md)
- [Back to Interfaces](../06_interfaces.md)
- [Token Model](token_model.md)

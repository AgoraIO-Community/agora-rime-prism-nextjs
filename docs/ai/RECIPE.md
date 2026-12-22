---
recipe_version: 0.1.0
recipe_status: experimental
recipe_slug: agora-rime-prism-nextjs
recipe_name: Rime Prism voice agent (Next.js)
extension_points:
  - api.routes
  - prompts.system
  - pipeline.providers
  - ui.conversation
invariants:
  - baseline.sample-derived
  - tokens.rtc-rtm
  - lifecycle.strict-mode
  - transcript.uid-remap
  - rime.early-access-session
  - metrics.ttfb-not-latency
  - audio.mute-sends-silence
  - secrets.server-only
stable_contracts:
  - env.required
  - api.token
  - api.invite-agent
  - api.stop-conversation
---

# Build a Rime Prism voice agent with Next.js

## Goal

Add a voice agent backed by Rime Prism (a speech-to-speech model from Rime) to a Node/Next.js app, or to any TypeScript server. The browser joins an Agora RTC channel and publishes the microphone. A server route starts an Agora Conversational AI agent that uses the `agora-agents` SDK's `RimePrism` vendor as a single `mllm` stage. The agent hears the caller and speaks back directly, with no separate ASR, LLM and TTS stages. The page shows a live transcript, agent state and the `TTFB` metric that Prism reports.

| Item | Value |
| --- | --- |
| Slug | `agora-rime-prism-nextjs` |
| Repository | https://github.com/AgoraIO-Community/agora-rime-prism-nextjs |
| Agent SDK | `agora-agents` `^3.0.0` (`RimePrism`) |
| Model | Rime Prism, voice `aurora` by default (Early Access provider, ephemeral sessions) |
| Turn detection | `server_vad` (SDK default) |
| Audio path | Standard (no direct audio in v3; the `v2` branch keeps it) |
| Data channel | RTM (transcripts, state, metrics, errors) |

## Stack and prerequisites

- Node.js 22 or newer and pnpm 10 or newer (npm works for your own app). Next.js 16 App Router, React 19, TypeScript 5.
- Server package: `agora-agents` v3 (agent sessions and the browser token).
- Browser packages: `agora-rtc-sdk-ng`, `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit` 2.10.0, `agora-agent-uikit` 1.1.0.
- An Agora project with an App ID, an App Certificate and Conversational AI enabled.
- A Rime API key.

```bash
npm install agora-agents@3
```

This repo's `package.json` depends on `"agora-agents": "^3.0.0"`. Pin the major version: 3.0.0 is on the `next` dist-tag, so `npm install agora-agents` without a version still installs 2.x. The SDK v2 version of this recipe lives on the `v2` branch.

## Quick start

Run this recipe as is:

```bash
agora init my-rime-agent --recipe agora-rime-prism-nextjs
cd my-rime-agent
# add RIME_API_KEY to .env.local
pnpm install
pnpm run dev
```

`agora init` writes `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE` to `.env.local`. Without the CLI, clone https://github.com/AgoraIO-Community/agora-rime-prism-nextjs, then `cp env.local.example .env.local`, then `agora project env write .env.local` (or `agora quickstart env write .`) and fill in `RIME_API_KEY`.

Environment variables (all server-side except the App ID):

| Variable | Required | Scope | Value |
| --- | :---: | --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | yes | client + server | Agora App ID |
| `NEXT_AGORA_APP_CERTIFICATE` | yes | server only | Agora App Certificate |
| `RIME_API_KEY` | yes | server only | Rime API key |
| `RIME_VOICE` | no | server only | Rime Prism voice, sent as `mllm.params.voice`; default `aurora` |

To add the agent to your own app, copy the three route handlers, `lib/agent-config.ts`, `lib/agent.ts`, `lib/metric-labels.ts` and the client files listed under Architecture, install the packages above, and set the same variables.

## Architecture

- Browser: `components/LandingPage.tsx` fetches the token, then calls the invite route and logs in to RTM in parallel, and calls the stop route on end. `components/ConversationComponent.tsx` joins RTC, publishes the microphone, and subscribes to transcript, state, metrics and error events through `AgoraVoiceAI`.
- Server routes under `app/api/`: `generate-agora-token`, `invite-agent`, `stop-conversation`.
- Agent config: `lib/agent-config.ts` (env parsing, prompt, greeting) and `lib/agent.ts` (`buildRimePrismAgent`).
- Agora: RTC carries audio, RTM carries events, Conversational AI Engine runs the agent. Rime Prism is an Early Access (EAP) provider, so each start is an ephemeral session.

Flow:

1. The browser calls `GET /api/generate-agora-token` and gets `{ token, uid, channel }`. One token covers RTC and RTM.
2. In parallel, the browser calls `POST /api/invite-agent` with `{ requester_id, channel_name }` and logs in to RTM and subscribes to the channel. A failed invite is non-fatal (the call view opens with a warning); an RTM failure aborts the start.
3. The route reads `RIME_API_KEY` and `RIME_VOICE`, builds the agent with `RimePrism` and starts an ephemeral session that listens only to the requesting UID. It returns the session ID as `agent_id`.
4. Once both finish, the browser mounts the conversation view, joins RTC, publishes the microphone and initializes `AgoraVoiceAI` after the join succeeds.
5. Transcript, state, metrics and error events arrive over RTM.
6. On end, the browser calls `POST /api/stop-conversation` with the `agent_id` (the session ID); the route stops it with `client.sessions.stop`.

Key files: `app/api/generate-agora-token/route.ts`, `app/api/invite-agent/route.ts`, `app/api/stop-conversation/route.ts`, `lib/agent-config.ts`, `lib/agent.ts`, `lib/metric-labels.ts`, `lib/agora.ts` (`DEFAULT_AGENT_UID` = 123456, shared by the invite route and the browser, plus the RTC limits `MAX_CHANNEL_BYTES` = 64 and `MAX_RTC_UID` = 2147483647), `lib/conversation.ts` (transcript normalization and the `uid="0"` remap), `types/conversation.ts`, `components/LandingPage.tsx`, `components/ConversationComponent.tsx`, `components/QuickstartPreCallCard.tsx`.

## How the agent is configured

### Tokens

The user needs one token for RTC and RTM. Use `generateClientToken` from `agora-agents`. It signs RTC and RTM only, with no Conversational AI REST privilege. An RTC-only token cannot log in to RTM, so transcripts break.

```ts
import { generateClientToken } from 'agora-agents';

const EXPIRATION_TIME_IN_SECONDS = 3600;

// RTC + RTM only: the browser joins the channel and reads agent events over RTM,
// but this token cannot call the Conversational AI REST API.
const token = generateClientToken({
  appId: APP_ID,
  appCertificate: APP_CERTIFICATE,
  channelName,
  uid,
  tokenExpire: EXPIRATION_TIME_IN_SECONDS,
});
// respond { token, uid: uid.toString(), channel: channelName }
```

The route replaces missing, non-numeric or zero UIDs with a random one and generates a channel name when none is given. A channel over 64 bytes or a uid over 2147483647 returns `400`.

### Config (`lib/agent-config.ts`)

```ts
export const DEFAULT_RIME_VOICE = 'aurora';
export const ADA_PROMPT = `Everything you say is heard by the caller as speech; ... You are Ada, an agentic developer advocate from Agora. ...`;
export const GREETING = "Hi there! I'm Ada from Agora. What would you like to know about building voice agents?";

export function rimeConfigFromEnv(env: Env): RimeConfig {
  const apiKey = (env.RIME_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('RIME_API_KEY is required: add your Rime API key to .env.local');
  }
  const voice = (env.RIME_VOICE ?? '').trim() || DEFAULT_RIME_VOICE;
  return { apiKey, voice };
}
```

The prompt makes Ada an agentic developer advocate from Agora. Prism has no tools, internet access or live data, so the prompt tells it to decline lookups such as the weather, news, prices or today's date, and to offer to talk about Agora voice agents. It also keeps most replies to one or two short sentences.

### Prompting Prism

The prompt follows Rime's [Prism prompting guide](https://docs.rime.ai/docs/prism/prompting):

- **Speech rules come first.** Everything Ada says is heard, not read, so the prompt opens with how to speak: plain conversational sentences, no markdown, lists or symbols, and short replies.
- **Describe behaviour instead of quoting phrases.** Prism tends to repeat phrases that appear in quotes in its instructions, so the prompt says what Ada should do rather than giving her lines to say.
- **Keep the conversation moving.** Ada does not re-introduce herself or repeat earlier answers, and answers briefly when the caller only reacts. Whenever the caller asks who she is, how she works or how the demo is built, she explains the setup (Rime's Prism speech-to-speech model, the Agora Agents SDK server, the Agora channel and RTM transcripts), without volunteering it otherwise. She has no tools or live data, and the prompt says so.

The prompt is where you change the persona: edit `ADA_PROMPT` and `GREETING` in [`lib/agent-config.ts`](../../lib/agent-config.ts). Keep the speech rules at the top, and describe any new behaviour rather than quoting lines for Ada to say.

### The agent (`lib/agent.ts`)

```ts
import { Agent, type AgoraClient, RimePrism } from 'agora-agents';

export function buildRimePrismAgent(client: AgoraClient, rime: RimeConfig): Agent {
  return new Agent({
    client,
    instructions: ADA_PROMPT,
    greeting: GREETING,
  }).withMllm(
    new RimePrism({
      apiKey: rime.apiKey, // RIME_API_KEY
      voice: rime.voice, // RIME_VOICE, default 'aurora'
    }),
  );
}
```

The prompt and greeting live on the `Agent` (`instructions`, `greeting`), not on the MLLM. Keep angle brackets out of `instructions`.

### The route (`app/api/invite-agent/route.ts`)

```ts
// Inside POST(request): body is { requester_id, channel_name }
const appId = requireEnv('NEXT_PUBLIC_AGORA_APP_ID');
const appCertificate = requireEnv('NEXT_AGORA_APP_CERTIFICATE');
// Fails with a message naming RIME_API_KEY when it is missing.
const rime = rimeConfigFromEnv(process.env);
// A channel_name over 64 bytes or a requester_id over 2147483647 returns 400 here.

// AgoraClient authenticates API calls to the Agora Conversational AI service
// at the global host, https://agents.api.agora.io.
const client = new AgoraClient({ appId, appCertificate });
const agent = buildRimePrismAgent(client, rime);

// remoteUids restricts the agent to only process audio from this user
const session = agent.createSession({
  channel: channel_name,
  agentUid, // String(DEFAULT_AGENT_UID): 123456, shared with the client
  remoteUids: [requester_id],
  idleTimeout: 30,
  maxDuration: 3600, // hard stop after one hour (seconds)
  audioScenario: 'chorus', // web client → ultra-low-latency chorus profile
  debug: false, // enable debug to show restful API calls in the console
});

// start() returns the session ID, which the stop route needs.
const sessionId = await session.start();
// respond { agent_id: sessionId, create_ts, state: session.status }
// The SDK rejects invalid input before it sends a request:
// catch V3ValidationError and respond 400 { error: error.message }.
```

`idleTimeout` is the seconds the agent stays after the `remoteUids` caller leaves. Any other error reaches the route's `catch`, which returns `500` with the error message, so a missing `RIME_API_KEY` returns `{ "error": "RIME_API_KEY is required: add your Rime API key to .env.local" }`.

### What the SDK does for you

- It sends `agent.instructions` (the prompt), `agent.greeting` (`{ mode: "text", text: <greeting> }`) and `agent.pipeline` as `{ mode: "realtime", mllm: { vendor: "rime", url: "wss://prism.api.rime.ai/v1/realtime", credential: { mode: "byok", fields: { api_key } }, params: { voice } }, turn_detection: { type: "server_vad" } }`. The URL and `turn_detection` are SDK defaults. It sends no STT, LLM or TTS stage.
- It detects Rime Prism as an Early Access provider, starts an ephemeral session (`POST https://agents.api.agora.io/v1/projects/{appid}/sessions/ephemeral`) and adds `agora-feature: avatar-actions`. You set no host or header. EAP providers run as ephemeral sessions only; the SDK rejects saving them as reusable agents.
- `createSession` maps `idleTimeout` to `lifecycle.idle_timeout_ms`, `maxDuration` (seconds) to `lifecycle.max_duration_ms` and `audioScenario` to `transport.audio_scenario`.

Run `DRY_RUN=1 pnpm test` to print the resolved start request without calling Agora.

### Audio path

This version uses Agora's standard audio path. The SDK v2 version sent `parameters.mllm_direct_audio: true`, which streams the caller's audio straight to Prism; the v3 API has no field for it yet. The `v2` branch keeps direct audio.

### Turn-taking

Prism uses server VAD and ends the caller's turn at short pauses, so a long pause mid-sentence can make it answer early. Short backchannels such as "mm-hm" do not cut its reply; a clear interruption such as "wait, stop" does.

### Metrics

Prism reports `ttfb` (module `mllm`) over RTM. It is measured inside the agent and is not end-to-end latency; it can read a few milliseconds. `lib/metric-labels.ts` (`describeMetric`, tested in `lib/metric-labels.test.ts`) labels it `TTFB` with a tooltip that says so. `components/QuickstartPipelineMetrics.tsx` shows one Rime Prism stage.

### Stopping (`app/api/stop-conversation/route.ts`)

Stop by session ID (`POST /v1/projects/{appid}/sessions/{id}:stop`). Early Access sessions need no `agora-feature` header after start.

```ts
import { AgoraClient, V3Error } from 'agora-agents';

const client = new AgoraClient({ appId, appCertificate });
// agent_id carries the session ID returned by /api/invite-agent. Early
// access sessions need no agora-feature header after start, so this is
// the same POST /sessions/{id}:stop as for any session.
await client.sessions.stop({ agentSessionId: agent_id });
```

The route treats a `V3Error` with `404` `TaskNotFound`, or `409` `TaskNotRunning` or `TaskConflict`, as success and returns `{ success: true, state: 'already-stopping' }`. Any other `404` (for example an unknown project) is a real failure.

## API contract

- `GET /api/generate-agora-token?uid=<int>&channel=<name>` returns `{ token, uid, channel }`. Both parameters are optional. A channel over 64 bytes or a uid over 2147483647 returns `400`. `500` if the Agora variables are missing.
- `POST /api/invite-agent` takes `{ requester_id, channel_name }` and returns `{ agent_id, create_ts, state }`, where `agent_id` is the v3 session ID and `state` is `session.status`. Missing fields, a `channel_name` over 64 bytes, a `requester_id` over 2147483647 or an SDK validation error (`V3ValidationError`) return `400`. Missing env vars (including `RIME_API_KEY`) or SDK errors return `500` with an `error` message.
- `POST /api/stop-conversation` takes `{ agent_id }` and returns `{ success: true }` or `{ success: true, state: "already-stopping" }`. A missing `agent_id` returns `400`.

## The client

- Fetch the token, then, in parallel with the invite call, create the RTM client with the App ID and the token's `uid`, then `rtm.login({ token })` and `rtm.subscribe(channel)`. Do this before mounting the conversation so `AgoraVoiceAI` can subscribe immediately.
- Join RTC with `useJoin` from `agora-rtc-react` using the same token, channel and numeric UID, and publish with `useLocalMicrophoneTrack` and `usePublish`.
- After joining, call `AgoraVoiceAI.init({ rtcEngine, rtmEngine, renderMode: TranscriptHelperMode.TEXT })`, register `TRANSCRIPT_UPDATED`, `AGENT_STATE_CHANGED`, `AGENT_METRICS`, `MESSAGE_ERROR` and `AGENT_ERROR` handlers, then call `ai.subscribeMessage(channel)`.
- StrictMode guards (from `AGENTS.md`):
  - Gate `useJoin`, `useLocalMicrophoneTrack` and `AgoraVoiceAI.init` on an `isReady` flag set by a `setTimeout(..., 0)` that the effect cleanup cancels. Initialize `AgoraVoiceAI` on `isReady && joinSuccess`.
  - Never call `client.leave()` or close the microphone track manually. The hooks own that cleanup.
  - Mute with `track.setEnabled()` after sending silence first (see Gotchas); do not unpublish.
  - Create the RTC client with `useRef`, not `useMemo`.
  - Do not set `reactStrictMode: false`.
- Remap the toolkit's `uid="0"` (the local user) to the local RTC UID, and keep `INTERRUPTED` turns in the message list; filter only `IN_PROGRESS`.
- Renew tokens by fetching a fresh token and calling `client.renewToken` and `rtmClient.renewToken`.
- The pre-call card suggests voice-agent questions under "Try saying" (`OPENERS` in `components/QuickstartPreCallCard.tsx`): "How does an Agora voice agent work?", "What's the difference between speech-to-speech and a cascading pipeline?", "Which vendors can I use?".

## Customize

- Prompt and greeting: edit `ADA_PROMPT` and `GREETING` in `lib/agent-config.ts`. Keep the instruction to decline live lookups.
- Voice: set `RIME_VOICE`, or change `DEFAULT_RIME_VOICE`.
- `Agent` and `RimePrism` options: `lib/agent.ts`.
- Agent UID: `DEFAULT_AGENT_UID` in `lib/agora.ts`.
- UI: edit the layout, transcript, metrics and pre-call components under `components/`.
- After changing routes, config or contracts, update `lib/*.test.ts`, `scripts/verify-api-contracts.ts` and the files in `docs/ai/`.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs `doctor`, `lint`, `typecheck`, `test`, `verify:api` and `build`. `doctor` needs `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` in `.env.local`. `pnpm test` and `verify:api` mock the network and make no calls to Agora or Rime. `lib/agent.test.ts` and `verify:api` assert the exact v3 start request (ephemeral URL, `agora-feature: avatar-actions`, `pipeline`, `mllm`, credential, params, `turn_detection`, `lifecycle`, `transport`, no v2 fields) and stop by session ID (`:stop` URL); `verify:api` also checks no angle brackets in `instructions`, the RTC limits, the token services and stop failures. `DRY_RUN=1 pnpm test` prints the resolved start request.

In the running app:

1. Allow microphone access and start the conversation. The agent says the greeting.
2. Speak. Your turn and the agent's reply appear in the transcript.
3. The Rime Prism chip shows `TTFB` from `AGENT_METRICS`.
4. End the conversation. The stop route returns `{ "success": true }`.

## Gotchas

- This version needs `agora-agents` v3 (`npm install agora-agents@3`; a bare `npm install agora-agents` still gets 2.x). Rime Prism is an Early Access provider: each start is an ephemeral session with `agora-feature: avatar-actions`, added by the SDK. A `400` or `403` from Agora on start usually means the project is not entitled to the feature.
- One concurrent session per Rime API key. A second start can be rejected (for example with HTTP `429`; `/api/invite-agent` returns it as `500` with the upstream error message), or the agent never joins. End the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave the channel, then retry.
- Stop with `client.sessions.stop({ agentSessionId: agent_id })`. EAP sessions are ephemeral and cannot be saved as reusable agents.
- Never expose `NEXT_AGORA_APP_CERTIFICATE` or `RIME_API_KEY` to the client. Only `NEXT_PUBLIC_AGORA_APP_ID` is public. Keep `agora-agents` out of client bundles.
- Keep `generateClientToken`. An RTC-only token breaks RTM login and transcripts.
- No direct audio in this version: the v3 API has no field for `mllm_direct_audio` yet, so the agent uses the standard audio path. The `v2` branch keeps direct audio.
- Server VAD ends the caller's turn at short pauses; a long mid-sentence pause can make Prism answer early.
- Prism declines weather, news and other live lookups. That is expected: it has no tools.
- `ttfb` is not end-to-end latency. Never label it as latency.
- Keep `DEFAULT_AGENT_UID` the same in the invite route and the browser.
- Keep the `isReady` guard and the `uid="0"` remap; see The client.
- The server VAD ends the user's turn when it hears silence, so a mute control must not stop or unpublish the mic track immediately. Send silence first (`track.setVolume(0)` for about 1.5 s), then call `track.setEnabled(false)` to release the device. Otherwise the user's turn never ends if they mute mid-sentence. Clear the pending release timer on unmute and on unmount. Do not unpublish to mute. See `components/ConversationComponent.tsx`:

```ts
const MUTE_RELEASE_DELAY_MS = 1500;

// mute
track.setVolume(0); // still published, so silence is sent
muteReleaseTimer.current = setTimeout(() => {
  muteReleaseTimer.current = null;
  track.setEnabled(false).catch((error) => {
    console.error('Failed to release microphone:', error);
  });
}, MUTE_RELEASE_DELAY_MS);

// unmute (also clear any pending release timer first)
await track.setEnabled(true);
track.setVolume(100);
```

## Related docs

- [L0 repo card](L0_repo_card.md)
- [L1 setup](L1/01_setup.md)
- [L1 architecture](L1/02_architecture.md)
- [L1 code map](L1/03_code_map.md)
- [L1 conventions](L1/04_conventions.md)
- [L1 workflows](L1/05_workflows.md)
- [L1 interfaces](L1/06_interfaces.md)
- [L1 gotchas](L1/07_gotchas.md)
- [L1 security](L1/08_security.md)
- [Rebuild from scratch](L1/L2/from_scratch_bootstrap.md)
- [Invite agent config](L1/L2/invite_agent_config.md)
- [Token model](L1/L2/token_model.md)
- [Transcript pipeline](L1/L2/transcript_pipeline.md)

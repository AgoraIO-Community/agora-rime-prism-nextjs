# agora-rime-prism-nextjs

A Next.js voice agent on Rime Prism, a speech-to-speech model from [Rime](https://rime.ai), running on Agora Conversational AI Engine. You talk, the agent (Ada, an agentic developer advocate from Agora) answers in a Rime voice, and the page shows a live transcript, agent state and the `TTFB` metric that Prism reports. Built with the [`agora-agents`](https://www.npmjs.com/package/agora-agents) TypeScript SDK and its `RimePrism` vendor.

Built on `agora-agents` v3 (see [SDK version](#sdk-version)). Rime Prism is an Early Access (EAP) provider: each start is an ephemeral session, and the SDK adds the `agora-feature: avatar-actions` header for you, so you only supply credentials. Your Agora project must be entitled to the feature. The SDK v2 version of this recipe lives on the `v2` branch.

## Pipeline

Prism is a single speech-to-speech stage: there are no separate ASR, LLM and TTS stages.

| Stage | Vendor class | Configuration | Credentials |
| --- | --- | --- | --- |
| MLLM (speech to speech) | `RimePrism` | voice `aurora` (default), server VAD turn detection | `RIME_API_KEY` |

## Prerequisites

- Node.js 22+ and pnpm 10+.
- The [Agora CLI](https://github.com/AgoraIO-Community/cli) (optional, but the fastest path).
- An Agora project with an App ID, an App Certificate and Conversational AI enabled ([Agora Console](https://console.agora.io)).
- A Rime API key.
- `agora-agents` 3.x, installed from npm by `pnpm install` (see [SDK version](#sdk-version)).

## Run with the Agora CLI

```bash
agora init my-rime-agent --recipe agora-rime-prism-nextjs
cd my-rime-agent
```

`agora init` clones this repo, binds an Agora project and writes `.env.local` with `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE`. Add your Rime key to `.env.local`:

```bash
RIME_API_KEY=<your Rime API key>
```

Then:

```bash
pnpm install
pnpm run dev
```

Open the URL that `pnpm run dev` prints, allow microphone access, and start the conversation.

## Run from a manual clone

```bash
git clone https://github.com/AgoraIO-Community/agora-rime-prism-nextjs
cd agora-rime-prism-nextjs
cp env.local.example .env.local
agora project use <your-project>     # or pass --project <name-or-id> below
agora project env write .env.local   # or: agora quickstart env write .
pnpm install
```

Copy the example first: `agora project env write` updates the two Agora keys in place and keeps the Rime lines. On a clone without an existing `.env.local` it writes only the Agora keys. Then fill in `RIME_API_KEY` in `.env.local`.

Run `pnpm run dev`. If the agent does not join or transcripts are missing, run `agora project doctor --deep`.

## Environment variables

Defined in [`env.local.example`](./env.local.example).

| Variable | Required | Default | Scope | Description |
| --- | :---: | --- | --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | yes | | client + server | Agora App ID. |
| `NEXT_AGORA_APP_CERTIFICATE` | yes | | server only | Agora App Certificate. |
| `RIME_API_KEY` | yes | | server only | Rime API key. |
| `RIME_VOICE` | no | `aurora` | server only | Rime Prism voice, sent as `mllm.params.voice`. |

If `RIME_API_KEY` is missing or blank, `POST /api/invite-agent` returns `500` with `RIME_API_KEY is required: add your Rime API key to .env.local` before it calls Agora. `pnpm run doctor` checks for it too. Restart the dev server after changing `.env.local`.

## How it works

- The browser requests an RTC + RTM token from `/api/generate-agora-token`. It then calls `POST /api/invite-agent` and logs in to RTM (and subscribes to the channel) in parallel. Once both finish, it mounts the conversation view, joins the RTC channel and publishes the microphone. A failed invite is non-fatal: the call view still opens with a warning.
- `POST /api/invite-agent` reads the Rime settings with `rimeConfigFromEnv` in [`lib/agent-config.ts`](./lib/agent-config.ts), builds the agent with `buildRimePrismAgent` in [`lib/agent.ts`](./lib/agent.ts) and starts an ephemeral session (`POST /v1/projects/{appid}/sessions/ephemeral`). It returns the session ID as `agent_id`. The system prompt and greeting live in `lib/agent-config.ts` and are set on the `Agent` (`instructions`, `greeting`).
- The pipeline is `pipeline.mode: realtime` with one `mllm`. `RimePrism` sends `vendor: "rime"` with the Prism URL (`wss://prism.api.rime.ai/v1/realtime`), the key as `credential: { mode: "byok", fields: { api_key } }` and the voice in `params.voice`; the SDK sends `pipeline.turn_detection: { type: "server_vad" }`. The URL and turn detection are SDK defaults.
- Rime Prism is an Early Access provider, so the SDK adds `agora-feature: avatar-actions` to the start request automatically. EAP providers run as ephemeral sessions only; the SDK rejects saving them as reusable agents.
- Audio flows over RTC. Transcripts, agent state, metrics and errors arrive over RTM.
- `POST /api/stop-conversation` stops the session by ID with `client.sessions.stop` (`POST /v1/projects/{appid}/sessions/{id}:stop`). No feature header is needed to stop.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./system-architecture-dark.svg">
  <img src="./system-architecture.svg" alt="System architecture">
</picture>

## Audio path

This version uses Agora's standard audio path. The SDK v2 version sent `parameters.mllm_direct_audio: true`, which streams the caller's audio straight to Prism; the v3 API has no field for it yet. The `v2` branch keeps direct audio.

## Turn-taking and what to say

Prism has no tools, internet access or live data, so it cannot look up the weather, news, prices or today's date. The system prompt tells Ada to say so and offer to talk about Agora voice agents. The pre-call card suggests openers under "Try saying":

- "How does an Agora voice agent work?"
- "What's the difference between speech-to-speech and a cascading pipeline?"
- "Which vendors can I use?"

Prism uses server VAD and ends your turn at short pauses, so a long pause mid-sentence can make it answer early. Short backchannels such as "mm-hm" do not cut its reply; a clear interruption such as "wait, stop" does.

## Prompting Prism

The prompt follows Rime's [Prism prompting guide](https://docs.rime.ai/docs/prism/prompting):

- **Speech rules come first.** Everything Ada says is heard, not read, so the prompt opens with how to speak: plain conversational sentences, no markdown, lists or symbols, and short replies.
- **Describe behaviour instead of quoting phrases.** Prism tends to repeat phrases that appear in quotes in its instructions, so the prompt says what Ada should do rather than giving her lines to say.
- **Keep the conversation moving.** Ada does not re-introduce herself or repeat earlier answers, and answers briefly when the caller only reacts. Whenever the caller asks who she is, how she works or how the demo is built, she explains the setup (Rime's Prism speech-to-speech model, the Agora Agents SDK server, the Agora channel and RTM transcripts), without volunteering it otherwise. She has no tools or live data, and the prompt says so.

The prompt is where you change the persona: edit `ADA_PROMPT` and `GREETING` in [`lib/agent-config.ts`](./lib/agent-config.ts). Keep the speech rules at the top, and describe any new behaviour rather than quoting lines for Ada to say.

## Customize

- Prompt and greeting: `ADA_PROMPT` and `GREETING` in [`lib/agent-config.ts`](./lib/agent-config.ts).
- Voice: `RIME_VOICE` (default `aurora`, `DEFAULT_RIME_VOICE` in `lib/agent-config.ts`).
- Openers: `OPENERS` in [`components/QuickstartPreCallCard.tsx`](./components/QuickstartPreCallCard.tsx).

## Muting

Muting sends about 1.5 s of silence before it releases the microphone, so the server VAD hears the pause and closes your turn. Stopping the track instantly would leave the turn open if you mute mid-sentence. The delay is `MUTE_RELEASE_DELAY_MS` in [`components/ConversationComponent.tsx`](./components/ConversationComponent.tsx).

## Metrics

Prism reports a `ttfb` metric (module `mllm`) over RTM. It is measured inside the agent, so it is not the end-to-end delay from when you stop speaking to when you hear the reply, and it can read only a few milliseconds. The UI labels it `TTFB` with a tooltip that says so; see [`lib/metric-labels.ts`](./lib/metric-labels.ts).

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm test            # agent config, metric labels and the SDK start body
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs `pnpm run doctor` and then these. `doctor` needs `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` in `.env.local`. `pnpm test` and `verify:api` mock the network and make no calls to Agora or Rime. They check the exact v3 start request (ephemeral URL, `agora-feature` header, pipeline, turn detection, lifecycle, transport, no v2 fields) and stop by session ID; `verify:api` also checks RTC limits and token services. To print the resolved start request (ephemeral URL, `agora-feature` header and body, with the token redacted), run:

```bash
DRY_RUN=1 pnpm test
```

## SDK version

This version uses the `agora-agents` v3 SDK. `package.json` depends on the published release:

```json
"agora-agents": "^3.0.0"
```

To add it to your own app, pin the major version: `npm install agora-agents@3`. 3.0.0 is on the `next` dist-tag, so `npm install agora-agents` without a version still installs 2.x. The SDK v2 version of this recipe lives on the `v2` branch.

## Deploy

Set `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` (and optionally `RIME_VOICE`) in your host, for example in the Vercel project's environment variables. Keep `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` server-side.

The included `Dockerfile` builds a standalone production image.

## Troubleshooting

- Agent does not join, or transcripts are missing: run `agora project doctor --deep`.
- `/api/invite-agent` returns `RIME_API_KEY is required`: add `RIME_API_KEY` to `.env.local` and restart the dev server.
- A second session fails to start: a Rime API key allows one concurrent session. The start can be rejected (for example with HTTP `429`; `/api/invite-agent` returns it as `500` with the upstream error message), or the agent never joins. End the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave the channel, then retry.
- Start returns 400 or 403 from Agora: check that your Agora project is entitled to the Rime Prism Early Access feature (`avatar-actions`). A 400 can also be an invalid request rejected by the SDK, or a channel name over 64 bytes or a `requester_id` over 2147483647.
- The agent answers before you finish: server VAD ends your turn at short pauses. Pause less, or keep pauses short, mid-sentence.
- The agent declines to check the weather or news: expected. Prism has no tools or live data.
- RTM login fails: keep `generateClientToken` from `agora-agents` in the token route. It signs RTC and RTM; an RTC-only token cannot log in to RTM.
- Agent joins but never speaks: check `RIME_API_KEY`, and that `RIME_VOICE` is a valid Rime voice (or unset).
- Transcript speakers inverted: check the `uid === "0"` remap in `normalizeTranscript` in [`lib/conversation.ts`](./lib/conversation.ts), called from [`components/ConversationComponent.tsx`](./components/ConversationComponent.tsx).

## More docs

- [AGENTS.md](./AGENTS.md)
- [docs/ai/RECIPE.md](./docs/ai/RECIPE.md)
- [docs/ai/L0_repo_card.md](./docs/ai/L0_repo_card.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

Licensed under [MIT](./LICENSE).

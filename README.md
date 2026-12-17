# agora-rime-prism-nextjs

A Next.js voice agent on Rime Prism, a speech-to-speech model from [Rime](https://rime.ai), running on Agora Conversational AI Engine. You talk, the agent (Ada, an agentic developer advocate from Agora) answers in a Rime voice, and the page shows a live transcript, agent state and the `TTFB` metric that Prism reports. Built with the [`agora-agents`](https://www.npmjs.com/package/agora-agents) TypeScript SDK and its `RimePrism` vendor.

Rime Prism is a preview model. The SDK routes every session whose MLLM vendor is `rime` to Agora's preview endpoint for you; you only supply credentials. It requires `agora-agents` 2.21.0 or later (see [SDK version](#sdk-version)).

## Pipeline

Prism is a single speech-to-speech stage: there are no separate ASR, LLM and TTS stages.

| Stage | Vendor class | Configuration | Credentials |
| --- | --- | --- | --- |
| MLLM (speech to speech) | `RimePrism` | voice `aurora` (default), server VAD turn detection, direct audio | `RIME_API_KEY` |

## Prerequisites

- Node.js 22+ and pnpm 10+.
- The [Agora CLI](https://github.com/AgoraIO-Community/cli) (optional, but the fastest path).
- An Agora project with an App ID, an App Certificate and Conversational AI enabled ([Agora Console](https://console.agora.io)).
- A Rime API key.
- `agora-agents` 2.21.0 or later (see [SDK version](#sdk-version)). Until 2.21.0 is published, `package.json` links a local SDK checkout, so `pnpm install` only works if that checkout exists at the linked path, or after you switch the dependency to the published `agora-agents@^2.21.0`.

## Run with the Agora CLI

```bash
agora init my-rime-agent --recipe agora-rime-prism-nextjs
cd my-rime-agent
```

`agora init` clones this repo, binds an Agora project and writes `.env.local` with `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE`. Add your Rime key to `.env.local`:

```bash
RIME_API_KEY=<your Rime API key>
```

Then (see [SDK version](#sdk-version) first: `pnpm install` needs the linked SDK checkout or the published `agora-agents@^2.21.0`):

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

Copy the example first: `agora project env write` updates the two Agora keys in place and keeps the Rime lines. On a clone without an existing `.env.local` it writes only the Agora keys. Then fill in `RIME_API_KEY` in `.env.local`. As above, `pnpm install` needs the linked SDK checkout or the published `agora-agents@^2.21.0` (see [SDK version](#sdk-version)).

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
- `POST /api/invite-agent` reads the Rime settings with `rimeConfigFromEnv` in [`lib/agent-config.ts`](./lib/agent-config.ts), builds the agent with `buildRimePrismAgent` in [`lib/agent.ts`](./lib/agent.ts) and starts it. The system prompt and greeting live in `lib/agent-config.ts` and are set on the MLLM.
- `RimePrism` sends `mllm.vendor: "rime"` with the Prism URL (`wss://prism.api.rime.ai/v1/realtime`), the voice in `params.voice`, the prompt as the first `mllm.messages` entry and `turn_detection: { mode: "server_vad" }`. The URL and turn detection are SDK defaults.
- Because the vendor is `rime`, the SDK sends the session to Agora's preview endpoint automatically. Rime text-to-speech (`tts.vendor: rime`) is unrelated and stays on production.
- Audio flows over RTC. Transcripts, agent state, metrics and errors arrive over RTM.
- `POST /api/stop-conversation` stops the agent through the preview route, `createPreviewRoute(client, [PreviewFeatures.RimePrism])`, with a ConvoAI token, because `client.stopAgent` only targets the production endpoint.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./system-architecture-dark.svg">
  <img src="./system-architecture.svg" alt="System architecture">
</picture>

## How direct audio works

[`lib/agent.ts`](./lib/agent.ts) sets `parameters.mllm_direct_audio: true`. This sends the caller's audio straight to Prism instead of through Agora's audio pipeline. In our tests it cut about 250–300 ms from the time between the end of the caller's speech and the agent's first audio.

Direct audio needs `turn_detection.mode` `server_vad`, mono audio, SAL (selective attention locking) off and no SIP or telephony. This session meets all four. The setting is fixed when the agent starts; an update call cannot change it. The SDK never turns it on by itself, so remove it from `parameters` if you need a setup that does not meet the requirements.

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
- **Keep the conversation moving.** Ada does not re-introduce herself or repeat earlier answers, and answers briefly when the caller only reacts. Whenever the caller asks who she is, how she works or how the demo is built, she explains the setup (Rime's Prism speech-to-speech model with direct audio, the Agora Agents SDK server, the Agora channel and RTM transcripts), without volunteering it otherwise. She has no tools or live data, and the prompt says so.

The prompt is where you change the persona: edit `ADA_PROMPT` and `GREETING` in [`lib/agent-config.ts`](./lib/agent-config.ts). Keep the speech rules at the top, and describe any new behaviour rather than quoting lines for Ada to say.

## Customize

- Prompt and greeting: `ADA_PROMPT` and `GREETING` in [`lib/agent-config.ts`](./lib/agent-config.ts).
- Voice: `RIME_VOICE` (default `aurora`, `DEFAULT_RIME_VOICE` in `lib/agent-config.ts`).
- Openers: `OPENERS` in [`components/QuickstartPreCallCard.tsx`](./components/QuickstartPreCallCard.tsx).
- Region: change `Area.US` in the invite and stop routes together.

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

`pnpm run verify` runs `pnpm run doctor` and then these. `doctor` needs `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` in `.env.local`. `pnpm test` and `verify:api` mock the network and make no calls to Agora or Rime. To print the resolved start request (preview URL, `agora-feature` header and body, with the token redacted), run:

```bash
DRY_RUN=1 pnpm test
```

## SDK version

Rime Prism needs `agora-agents` 2.21.0 or later. 2.21.0 is not published yet, so `package.json` links a local SDK checkout:

```json
"agora-agents": "file:../../../SDK_workspace/previews/rime-prism/agora-agents-ts"
```

The path is relative to this repo, and the checkout must have its `dist/` built. A fresh clone cannot `pnpm install` unless that checkout exists at that path; `pnpm-lock.yaml` records the same `file:` link. When 2.21.0 is published (or to install without the checkout), switch the dependency to the release and refresh the lockfile:

```json
"agora-agents": "^2.21.0"
```

```bash
pnpm install
```

`pnpm-workspace.yaml` already excludes `agora-agents@2.21.0` from `minimumReleaseAge`, so the fresh release installs without waiting.

## Deploy

Set `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` (and optionally `RIME_VOICE`) in your host, for example in the Vercel project's environment variables. Keep `NEXT_AGORA_APP_CERTIFICATE` and `RIME_API_KEY` server-side.

Before you deploy to Vercel or build the included `Dockerfile`, switch `package.json` to the published `"agora-agents": "^2.21.0"` and refresh the lockfile with `pnpm install`. The local `file:` link does not exist on a host and is outside the Docker build context, so neither can install it.

## Troubleshooting

- Agent does not join, or transcripts are missing: run `agora project doctor --deep`.
- `/api/invite-agent` returns `RIME_API_KEY is required`: add `RIME_API_KEY` to `.env.local` and restart the dev server.
- A second session fails to start: a Rime API key allows one concurrent session. The start can be rejected (for example with HTTP `429`; `/api/invite-agent` returns it as `500` with the upstream error message), or the agent never joins. End the other session, or, if its caller already left, wait about 30 s (`idleTimeout`) for that agent to leave the channel, then retry.
- The session does not go to the preview endpoint: Rime Prism needs `agora-agents` 2.21.0 or later for the automatic preview routing.
- The agent answers before you finish: server VAD ends your turn at short pauses. Pause less, or keep pauses short, mid-sentence.
- The agent declines to check the weather or news: expected. Prism has no tools or live data.
- RTM login fails: keep `RtcTokenBuilder.buildTokenWithRtm` in the token route. An RTC-only token cannot log in to RTM.
- Agent joins but never speaks: check `RIME_API_KEY`, and that `RIME_VOICE` is a valid Rime voice (or unset).
- Transcript speakers inverted: check the `uid === "0"` remap in `normalizeTranscript` in [`lib/conversation.ts`](./lib/conversation.ts), called from [`components/ConversationComponent.tsx`](./components/ConversationComponent.tsx).

## More docs

- [AGENTS.md](./AGENTS.md)
- [docs/ai/RECIPE.md](./docs/ai/RECIPE.md)
- [docs/ai/L0_repo_card.md](./docs/ai/L0_repo_card.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

Licensed under [MIT](./LICENSE).

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { AgoraClient, Area, PREVIEW_API_BASE_URL, PreviewFeatures } from 'agora-agents';

import { buildRimePrismAgent } from './agent';
import { EMMA_PROMPT, GREETING, rimeConfigFromEnv } from './agent-config';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type Recorded = { url: string; feature: string | null; body: Json };

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** Starts a session with the real SDK and records the /join request. */
async function startAndRecord(): Promise<Recorded> {
  const requests: Recorded[] = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
    const raw = input instanceof Request ? await input.clone().text() : init?.body;
    requests.push({ url, feature: headers.get('agora-feature'), body: JSON.parse(String(raw)) });
    return new Response(JSON.stringify({ agent_id: 'agent-xyz', create_ts: 1, status: 'RUNNING' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const client = new AgoraClient({
    area: Area.US,
    appId: 'a'.repeat(32),
    appCertificate: 'b'.repeat(32),
  });
  const rime = rimeConfigFromEnv({ RIME_API_KEY: 'rime-key' });
  const session = buildRimePrismAgent(client, rime).createSession({
    channel: 'room-1',
    agentUid: '1234',
    remoteUids: ['5678'],
    enableStringUid: false,
    idleTimeout: 30,
  });
  assert.equal(await session.start(), 'agent-xyz');
  const joins = requests.filter((request) => request.url.endsWith('/join'));
  assert.equal(joins.length, 1, 'expected one /join request');
  return joins[0];
}

test('start body: rime prism mllm with direct audio on the preview route', async () => {
  const join = await startAndRecord();

  // Preview route: preview base URL and the Rime Prism gate.
  assert.ok(join.url.startsWith(PREVIEW_API_BASE_URL), `expected preview URL, got ${join.url}`);
  assert.equal(join.feature, PreviewFeatures.RimePrism);

  const props = join.body.properties;
  for (const key of ['asr', 'llm', 'tts']) {
    assert.ok(!(key in props), `speech-to-speech session must not send ${key}`);
  }
  assert.deepEqual(props.mllm, {
    vendor: 'rime',
    url: 'wss://prism.api.rime.ai/v1/realtime',
    api_key: 'rime-key',
    greeting_message: GREETING,
    messages: [{ role: 'system', content: EMMA_PROMPT }],
    params: { voice: 'aurora' },
    turn_detection: { mode: 'server_vad' },
  });

  assert.equal(props.advanced_features.enable_rtm, true);
  assert.equal(props.advanced_features.enable_mllm, true);
  assert.equal(props.parameters.data_channel, 'rtm');
  assert.equal(props.parameters.enable_error_message, true);
  assert.equal(props.parameters.enable_metrics, true);
  assert.equal(props.parameters.mllm_direct_audio, true);
});

// Dry run: prints the resolved start request without calling Agora.
// Run with: DRY_RUN=1 pnpm test
test('dry run prints the resolved start body', { skip: !process.env.DRY_RUN }, async () => {
  const join = await startAndRecord();
  const body = { ...join.body, properties: { ...join.body.properties, token: '<redacted>' } };
  console.log(`POST ${join.url}\nagora-feature: ${join.feature}\n${JSON.stringify(body, null, 2)}`);
});

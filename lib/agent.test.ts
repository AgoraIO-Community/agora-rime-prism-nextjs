import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { AgoraClient } from 'agora-agents';

import { buildRimePrismAgent } from './agent';
import { ADA_PROMPT, GREETING, rimeConfigFromEnv } from './agent-config';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type Recorded = { method: string; url: string; feature: string | null; body: Json };

const APP_ID = 'a'.repeat(32);
const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.AGORA_AGENTS_V3_BASE_URL;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.AGORA_AGENTS_V3_BASE_URL;
  else process.env.AGORA_AGENTS_V3_BASE_URL = originalBaseUrl;
});

/** Starts and stops a session with the real SDK and records the v3 requests. */
async function startAndRecord(): Promise<Recorded[]> {
  // Check the SDK's default host, not one set in the shell.
  delete process.env.AGORA_AGENTS_V3_BASE_URL;
  const requests: Recorded[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const raw = await request.text();
    requests.push({
      method: request.method,
      url: request.url,
      feature: request.headers.get('agora-feature'),
      body: raw ? JSON.parse(raw) : null,
    });
    return Response.json({ agent_session_id: 'session-xyz', create_ts: 1, status: 'starting' });
  }) as typeof fetch;

  const client = new AgoraClient({ appId: APP_ID, appCertificate: 'b'.repeat(32) });
  const rime = rimeConfigFromEnv({ RIME_API_KEY: 'rime-key' });
  const session = buildRimePrismAgent(client, rime).createSession({
    channel: 'room-1',
    agentUid: '1234',
    remoteUids: ['5678'],
    idleTimeout: 30,
    maxDuration: 3600,
    audioScenario: 'chorus',
  });
  assert.equal(await session.start(), 'session-xyz');
  await session.stop();
  return requests;
}

test('start body: rime prism ephemeral session with the avatar-actions feature', async () => {
  const [start, stop] = await startAndRecord();

  // Early access provider: ephemeral session plus the feature header.
  assert.equal(start.method, 'POST');
  assert.equal(start.url, `https://agents.api.agora.io/v1/projects/${APP_ID}/sessions/ephemeral`);
  assert.equal(start.feature, 'avatar-actions');

  const agent = start.body.agent;
  assert.equal(agent.instructions, ADA_PROMPT);
  assert.deepEqual(agent.greeting, { mode: 'text', text: GREETING });
  assert.deepEqual(agent.pipeline, {
    mode: 'realtime',
    mllm: {
      vendor: 'rime',
      url: 'wss://prism.api.rime.ai/v1/realtime',
      credential: { mode: 'byok', fields: { api_key: 'rime-key' } },
      params: { voice: 'aurora' },
    },
    turn_detection: { type: 'server_vad' },
  });
  assert.deepEqual(start.body.lifecycle, { idle_timeout_ms: 30000, max_duration_ms: 3600000 });
  assert.equal(start.body.transport.audio_scenario, 'chorus');

  // v2-only fields are gone; the v3 API has no direct audio field yet.
  const raw = JSON.stringify(start.body);
  for (const field of ['properties', 'advanced_features', 'parameters', 'mllm_direct_audio', 'enable_rtm', 'data_channel']) {
    assert.ok(!raw.includes(`"${field}"`), `v3 start body must not contain ${field}`);
  }

  // Stop by session ID needs no feature header.
  assert.equal(stop.method, 'POST');
  assert.equal(stop.url, `https://agents.api.agora.io/v1/projects/${APP_ID}/sessions/session-xyz:stop`);
});

// Dry run: prints the resolved start request without calling Agora.
// Run with: DRY_RUN=1 pnpm test
test('dry run prints the resolved start body', { skip: !process.env.DRY_RUN }, async () => {
  const [start] = await startAndRecord();
  const body = { ...start.body, transport: { ...start.body.transport, token: '<redacted>' } };
  console.log(`POST ${start.url}\nagora-feature: ${start.feature}\n${JSON.stringify(body, null, 2)}`);
});

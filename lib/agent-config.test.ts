import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_RIME_VOICE, EMMA_PROMPT, rimeConfigFromEnv } from './agent-config';

test('RIME_API_KEY is required', () => {
  for (const value of [undefined, '', '   ']) {
    assert.throws(
      () => rimeConfigFromEnv({ RIME_API_KEY: value }),
      /RIME_API_KEY is required/,
    );
  }
});

test('RIME_VOICE defaults to aurora and is trimmed', () => {
  assert.deepEqual(rimeConfigFromEnv({ RIME_API_KEY: ' key ' }), {
    apiKey: 'key',
    voice: DEFAULT_RIME_VOICE,
  });
  assert.equal(DEFAULT_RIME_VOICE, 'aurora');
  assert.equal(rimeConfigFromEnv({ RIME_API_KEY: 'key', RIME_VOICE: '  ' }).voice, 'aurora');
  assert.equal(rimeConfigFromEnv({ RIME_API_KEY: 'key', RIME_VOICE: ' custom ' }).voice, 'custom');
});

test('prompt keeps the agent conversational and declines live lookups', () => {
  assert.match(EMMA_PROMPT, /no tools, no internet access, and no live data/);
  assert.match(EMMA_PROMPT, /weather/);
  assert.match(EMMA_PROMPT, /one or two short sentences/);
});

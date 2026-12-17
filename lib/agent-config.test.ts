import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_RIME_VOICE, ADA_PROMPT, rimeConfigFromEnv } from './agent-config';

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

test('prompt is the Ada persona, declines live lookups and avoids repetition', () => {
  assert.match(ADA_PROMPT, /You are Ada, an agentic developer advocate from Agora/);
  assert.match(ADA_PROMPT, /Rime's Prism speech-to-speech model/);
  assert.match(ADA_PROMPT, /do not introduce yourself again/);
  assert.doesNotMatch(ADA_PROMPT, /"/, "quoted phrases get repeated by Prism");
  assert.match(ADA_PROMPT, /no tools, internet access or live data/);
  assert.match(ADA_PROMPT, /weather/);
  assert.match(ADA_PROMPT, /one or two short sentences/);
});

import { Agent, type AgoraClient, RimePrism } from 'agora-agents';
import { ADA_PROMPT, GREETING, type RimeConfig } from '@/lib/agent-config';

/**
 * Builds the Rime Prism speech-to-speech agent.
 *
 * RimePrism sends `mllm.vendor: "rime"`, fills in the Prism URL and defaults
 * turn detection to server_vad. Rime Prism is an early access provider: the SDK
 * runs it as an ephemeral session and adds the `agora-feature: avatar-actions`
 * header to the start request; no headers or URLs are needed here. The prompt
 * and greeting live on the agent.
 *
 * The v2 version also sent `parameters.mllm_direct_audio`, which streams caller
 * audio straight to Prism. The v3 API has no field for it yet, so this version
 * uses the standard audio path. The `v2` branch keeps direct audio.
 */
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

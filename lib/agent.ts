import { Agent, type AgoraClient, RimePrism } from 'agora-agents';
import { EMMA_PROMPT, GREETING, type RimeConfig } from '@/lib/agent-config';

/**
 * Builds the Rime Prism speech-to-speech agent.
 *
 * RimePrism sends `mllm.vendor: "rime"`, fills in the Prism URL and defaults
 * turn detection to `{ mode: "server_vad" }`. The SDK routes every
 * `vendor: "rime"` MLLM to the Conversational AI preview endpoint
 * (`PreviewFeatures.RimePrism`) automatically; no headers or URLs are needed.
 */
export function buildRimePrismAgent(client: AgoraClient, rime: RimeConfig): Agent {
  return new Agent({
    client,
    // RTM is required for transcript events in the browser client.
    advancedFeatures: { enable_rtm: true },
    // Required for browser RTM events:
    // - data_channel: 'rtm' enables RTM delivery path for state/metrics/errors
    // - enable_error_message emits AGENT_ERROR payloads
    // - enable_metrics emits AGENT_METRICS payloads (Prism reports ttfb)
    // mllm_direct_audio sends caller audio straight to Prism for a faster
    // reply. It needs server_vad turn detection, mono audio, SAL off and no
    // SIP, which this session meets. It is fixed once the agent starts.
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
      instructions: EMMA_PROMPT,
      greetingMessage: GREETING,
    }),
  );
}

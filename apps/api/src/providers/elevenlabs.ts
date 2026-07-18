import { buildFirstMessage, buildSystemPrompt } from '@/modules/calls/prompt'
import type {
  CallOutcome,
  ProviderCallStatus,
  ProviderCapabilities,
  StartCallInput,
  VoiceCallProvider
} from '@/modules/calls/provider'
import type { Region } from '@/modules/calls/regions'
import { configuredRegions } from '@/modules/calls/regions'

export interface ElevenLabsConfig {
  apiKey: string
  agentId: string
  phoneNumberIds: Partial<Record<Region, string>>
}

const OUTBOUND_CALL_URL =
  'https://api.elevenlabs.io/v1/convai/twilio/outbound-call'

const CONVERSATIONS_URL = 'https://api.elevenlabs.io/v1/convai/conversations'

const STATE_BY_STATUS: Record<string, ProviderCallStatus['state']> = {
  done: 'done',
  failed: 'failed',
  processing: 'processing'
}

// The analysis blob is produced by the dashboard agent's evaluation config,
// outside this repo; only the two stable fields are trusted here.
export function normalizeAnalysis(analysis: unknown): CallOutcome | null {
  if (!analysis || typeof analysis !== 'object') {
    return null
  }

  const data = analysis as {
    call_successful?: unknown
    transcript_summary?: unknown
  }

  return {
    objective_met: data.call_successful === 'success',
    summary:
      typeof data.transcript_summary === 'string'
        ? data.transcript_summary
        : '',
    details: '',
    follow_ups: []
  }
}

export class ElevenLabsProvider implements VoiceCallProvider {
  readonly id = 'elevenlabs'

  // Steering requires the self-hosted Twilio media bridge (or the
  // enterprise monitor WebSocket); the native integration cannot steer.
  readonly capabilities: ProviderCapabilities

  constructor(private readonly config: ElevenLabsConfig) {
    this.capabilities = {
      languages: ['pt-BR', 'pt', 'en', 'es'],
      supportedRegions: configuredRegions(config.phoneNumberIds),
      steering: false,
      // Requires the dashboard agent's keypad touch-tone system tool
      // (play_keypad_touch_tone) to be enabled — configured outside this
      // repo, in the ElevenLabs dashboard.
      dtmf: true,
      costPerMinuteUsd: 0.1
    }
  }

  async startCall(input: StartCallInput): Promise<{ providerCallId: string }> {
    const phoneNumberId = this.config.phoneNumberIds[input.region]

    if (!phoneNumberId) {
      throw new Error(
        `No ElevenLabs phone number configured for region ${input.region}`
      )
    }

    const response = await fetch(OUTBOUND_CALL_URL, {
      method: 'POST',
      headers: {
        'xi-api-key': this.config.apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        agent_id: this.config.agentId,
        agent_phone_number_id: phoneNumberId,
        to_number: input.toNumber,
        conversation_initiation_client_data: {
          conversation_config_override: {
            agent: {
              first_message: buildFirstMessage(input.language),
              prompt: { prompt: buildSystemPrompt(input) },
              language: input.language.split('-')[0].toLowerCase()
            }
          },
          dynamic_variables: {
            call_id: input.callId,
            objective: input.objective
          }
        }
      })
    })

    if (!response.ok) {
      throw new Error(
        `ElevenLabs outbound call failed: ${response.status} ${await response.text()}`
      )
    }

    const data = (await response.json()) as {
      conversation_id?: string
      callSid?: string
    }
    const providerCallId = data.conversation_id ?? data.callSid

    if (!providerCallId) {
      throw new Error('ElevenLabs did not return a conversation id')
    }

    return { providerCallId }
  }

  async getStatus(providerCallId: string): Promise<ProviderCallStatus> {
    const response = await fetch(`${CONVERSATIONS_URL}/${providerCallId}`, {
      headers: { 'xi-api-key': this.config.apiKey }
    })

    if (!response.ok) {
      throw new Error(
        `ElevenLabs conversation lookup failed: ${response.status} ${await response.text()}`
      )
    }

    const data = (await response.json()) as {
      status?: string
      transcript?: unknown
      analysis?: unknown
      metadata?: {
        call_duration_secs?: number
        accepted_time_unix_secs?: number
      }
    }

    return {
      state: STATE_BY_STATUS[data.status ?? ''] ?? 'in_progress',
      answered: typeof data.metadata?.accepted_time_unix_secs === 'number',
      durationSecs: data.metadata?.call_duration_secs,
      transcript: data.transcript,
      outcome: normalizeAnalysis(data.analysis) ?? undefined
    }
  }
}

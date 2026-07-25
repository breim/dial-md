import {
  buildAgentInstructions,
  buildFirstMessage
} from '@/modules/calls/prompt'
import type {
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

export class ElevenLabsProvider implements VoiceCallProvider {
  readonly id = 'elevenlabs'

  readonly capabilities: ProviderCapabilities

  constructor(private readonly config: ElevenLabsConfig) {
    this.capabilities = {
      languages: ['pt-BR', 'pt', 'en', 'es'],
      supportedRegions: configuredRegions(config.phoneNumberIds),
      // Requires the dashboard agent's keypad touch-tone system tool
      // (play_keypad_touch_tone) to be enabled — configured outside this
      // repo, in the ElevenLabs dashboard.
      dtmf: true,
      costPerMinuteUsd: 0.1
    }
  }

  // max_duration_seconds is not one of the fields conversation_config_override
  // accepts (only agent.*, tts.* and conversation.text_only), so the per-call
  // cap cannot be sent from here: it has to be set on the agent in the
  // ElevenLabs dashboard, like the keypad tool above. Settlement caps the
  // debit at the hold so an overrun costs us margin, never the customer.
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
              // The same instruction set xAI runs, so switching providers
              // never changes call behavior. Tool definitions cannot ride
              // along (no tools field in the override): the dashboard
              // agent's end_call and ask-supervisor webhook tools must
              // mirror the canonical descriptions exported by prompt.ts.
              prompt: { prompt: buildAgentInstructions(input) },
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
      metadata?: {
        call_duration_secs?: number
        accepted_time_unix_secs?: number
      }
    }

    // No outcome here: settlement grades every call from the persisted
    // transcript so xAI and ElevenLabs return the same shape.
    return {
      state: STATE_BY_STATUS[data.status ?? ''] ?? 'in_progress',
      answered: typeof data.metadata?.accepted_time_unix_secs === 'number',
      durationSecs: data.metadata?.call_duration_secs,
      transcript: data.transcript
    }
  }
}

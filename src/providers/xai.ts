import type {
  ProviderCapabilities,
  VoiceCallProvider
} from '@/modules/calls/provider'

// Placeholder adapter: proves the provider contract with a second shape.
// Empty languages keep it out of routing until the SIP integration lands.
export class XaiProvider implements VoiceCallProvider {
  readonly id = 'xai'

  readonly capabilities: ProviderCapabilities = {
    languages: [],
    steering: false,
    costPerMinuteUsd: 0.06
  }

  constructor(private readonly apiKey: string) {}

  startCall(): Promise<{ providerCallId: string }> {
    return Promise.reject(
      new Error('x.ai provider is not implemented yet (requires SIP trunking)')
    )
  }
}

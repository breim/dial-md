import { config } from '@/config'
import { providerRegistry } from '@/modules/calls/registry'
import { ElevenLabsProvider } from '@/providers/elevenlabs'
import { XaiProvider } from '@/providers/xai'

export function registerProviders() {
  const { apiKey, agentId, phoneNumberId } = config.elevenlabs

  if (apiKey && agentId && phoneNumberId) {
    providerRegistry.register(
      new ElevenLabsProvider({ apiKey, agentId, phoneNumberId })
    )
  }

  if (config.xai.apiKey) {
    providerRegistry.register(new XaiProvider(config.xai.apiKey))
  }
}

import { config } from '@/config'
import { configuredRegions } from '@/modules/calls/regions'
import { providerRegistry } from '@/modules/calls/registry'
import { ElevenLabsProvider } from '@/providers/elevenlabs'
import { XaiProvider } from '@/providers/xai'

export function registerProviders() {
  const { apiKey, agentId, phoneNumberIds } = config.elevenlabs

  if (apiKey && agentId && configuredRegions(phoneNumberIds).length > 0) {
    providerRegistry.register(
      new ElevenLabsProvider({ apiKey, agentId, phoneNumberIds })
    )
  }

  const { accountSid, authToken, fromNumbers } = config.twilio
  const xai = config.xai

  if (
    xai.apiKey &&
    xai.sipNumber &&
    accountSid &&
    authToken &&
    configuredRegions(fromNumbers).length > 0
  ) {
    providerRegistry.register(
      new XaiProvider({
        apiKey: xai.apiKey,
        sipNumber: xai.sipNumber,
        summaryModel: xai.summaryModel,
        sipUsername: xai.sipUsername,
        sipPassword: xai.sipPassword,
        twilio: { accountSid, authToken, fromNumbers }
      })
    )
  }
}

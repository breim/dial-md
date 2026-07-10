import type { VoiceCallProvider } from '@/modules/calls/provider'

const primarySubtag = (tag: string) => tag.split('-')[0].toLowerCase()

export class ProviderRegistry {
  private providers = new Map<string, VoiceCallProvider>()

  register(provider: VoiceCallProvider) {
    this.providers.set(provider.id, provider)
  }

  get(id: string): VoiceCallProvider | null {
    return this.providers.get(id) ?? null
  }

  pick(language: string): VoiceCallProvider | null {
    const wanted = primarySubtag(language)
    const capable = [...this.providers.values()]
      .filter(provider =>
        provider.capabilities.languages.some(
          lang => primarySubtag(lang) === wanted
        )
      )
      .sort(
        (a, b) =>
          a.capabilities.costPerMinuteUsd - b.capabilities.costPerMinuteUsd
      )

    return capable[0] ?? null
  }
}

export const providerRegistry = new ProviderRegistry()

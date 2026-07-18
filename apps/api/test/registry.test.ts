import { describe, expect, it } from 'bun:test'

import type { Region } from '@/modules/calls/regions'
import { ProviderRegistry } from '@/modules/calls/registry'

const provider = (id: string, regions: Region[], costPerMinuteUsd: number) => ({
  id,
  capabilities: {
    languages: ['en'],
    supportedRegions: regions,
    steering: false,
    dtmf: false,
    costPerMinuteUsd
  },
  startCall: () => Promise.resolve({ providerCallId: id })
})

describe('ProviderRegistry.pick', () => {
  it('skips providers that do not cover the destination region', () => {
    const registry = new ProviderRegistry()

    registry.register(provider('us-only', ['us'], 0.01))
    registry.register(provider('everywhere', ['us', 'eu', 'br', 'in'], 0.1))

    expect(registry.pick('en', 'eu')?.id).toBe('everywhere')
  })

  it('prefers the cheapest provider covering language and region', () => {
    const registry = new ProviderRegistry()

    registry.register(provider('pricey', ['br'], 0.1))
    registry.register(provider('cheap', ['br'], 0.06))

    expect(registry.pick('en-US', 'br')?.id).toBe('cheap')
  })

  it('returns null when no provider covers the region', () => {
    const registry = new ProviderRegistry()

    registry.register(provider('us-only', ['us'], 0.01))

    expect(registry.pick('en', 'in')).toBeNull()
  })
})

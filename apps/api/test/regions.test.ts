import { describe, expect, it } from 'bun:test'

import {
  BLOCKED_PREFIXES,
  RATE_USD_CENTS_PER_MINUTE,
  resolveRegion
} from '@/modules/calls/regions'

describe('resolveRegion', () => {
  it('resolves US and Canadian numbers to us', () => {
    expect(resolveRegion('+14155551234')).toBe('us')
    expect(resolveRegion('+16045551234')).toBe('us')
  })

  it('keeps US territories in us', () => {
    expect(resolveRegion('+17875551234')).toBe('us')
    expect(resolveRegion('+13405551234')).toBe('us')
  })

  it('rejects sovereign Caribbean NANP countries', () => {
    expect(resolveRegion('+18685551234')).toBeNull()
    expect(resolveRegion('+18765551234')).toBeNull()
    expect(resolveRegion('+12425551234')).toBeNull()
  })

  it('resolves Brazil and India', () => {
    expect(resolveRegion('+5511999990000')).toBe('br')
    expect(resolveRegion('+919876543210')).toBe('in')
  })

  it('resolves EEA countries to eu', () => {
    expect(resolveRegion('+34695464918')).toBe('eu')
    expect(resolveRegion('+4915112345678')).toBe('eu')
    expect(resolveRegion('+3541234567')).toBe('eu')
    expect(resolveRegion('+4231234567')).toBe('eu')
  })

  it('rejects non-EEA European countries', () => {
    expect(resolveRegion('+447911123456')).toBeNull()
    expect(resolveRegion('+41791234567')).toBeNull()
  })

  it('rejects unsupported destinations', () => {
    expect(resolveRegion('+79161234567')).toBeNull()
    expect(resolveRegion('+8613912345678')).toBeNull()
  })
})

describe('rates', () => {
  it('prices each region in USD cents per minute', () => {
    expect(RATE_USD_CENTS_PER_MINUTE).toEqual({
      us: 20,
      eu: 25,
      br: 28,
      in: 28
    })
  })

  it('keeps premium-rate prefixes blocked', () => {
    expect(BLOCKED_PREFIXES).toContain('+1900')
    expect(BLOCKED_PREFIXES).toContain('+55900')
  })
})

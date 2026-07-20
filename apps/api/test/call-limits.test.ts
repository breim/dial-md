import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY
delete process.env.XAI_API_KEY
delete process.env.ELEVENLABS_API_KEY

const { app } = await import('@/app')
const { providerRegistry } = await import('@/modules/calls/registry')
const { Ledger } = await import('@/modules/credits/ledger')
const { CALL_LIMITS, SCREENING_REJECTION_LIMIT } =
  await import('@/modules/calls/limits')
const { db } = await import('@/db/client')
const { calls, screeningRejections } = await import('@/db/schema')
const { eq, sql } = await import('drizzle-orm')

providerRegistry.register({
  id: 'limits-mock',
  capabilities: {
    languages: ['pt-BR', 'en'],
    supportedRegions: ['us', 'eu', 'br', 'in'],
    dtmf: false,
    costPerMinuteUsd: 0.01
  },
  startCall: input => Promise.resolve({ providerCallId: `lim_${input.callId}` })
})

const json = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
) =>
  app.handle(
    new Request(`http://test.local${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    })
  )

const setupAgent = async (name: string, amountUsdCents: number) => {
  const agent = await (
    await json('/api/v1/agents', {
      name,
      email: `${name.toLowerCase()}@test.local`
    })
  ).json()

  if (amountUsdCents > 0) {
    await Ledger.topupFromStripe(
      agent.account_id,
      amountUsdCents,
      `cs_${agent.account_id}`
    )
  }

  return agent
}

const createCall = (apiKey: string, overrides: Record<string, unknown> = {}) =>
  json(
    '/api/v1/calls',
    {
      to_number: '+5511999990000',
      objective: 'Book a table for 2 at 8pm',
      max_duration_minutes: 5,
      ...overrides
    },
    { authorization: `Bearer ${apiKey}` }
  )

// br rate is 28 cents/min, so a 5-minute hold is 140 cents.
const HOLD_CENTS = 140

const seedHistory = (
  accountId: string,
  rows: { toNumber: string; count: number }
) =>
  db.insert(calls).values(
    Array.from({ length: rows.count }, () => ({
      accountId,
      provider: 'limits-mock',
      toNumber: rows.toNumber,
      region: 'br' as const,
      objective: 'seeded history',
      language: 'pt-BR',
      maxDurationMinutes: 5,
      status: 'completed' as const
    }))
  )

describe('per-account call caps', () => {
  it('rejects the call past the concurrency cap with a retry-after', async () => {
    const agent = await setupAgent('conc', HOLD_CENTS * 10)

    for (let i = 0; i < CALL_LIMITS.maxConcurrent; i++) {
      expect((await createCall(agent.api_key)).status).toBe(201)
    }

    const blocked = await createCall(agent.api_key)

    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBe('60')
    expect((await blocked.json()).error).toContain(
      String(CALL_LIMITS.maxConcurrent)
    )
  })

  it('rejects a call past the per-number daily cap', async () => {
    const agent = await setupAgent('pernum', HOLD_CENTS * 2)

    await seedHistory(agent.account_id, {
      toNumber: '+5511999990000',
      count: CALL_LIMITS.maxPerNumberPerDay
    })

    const blocked = await createCall(agent.api_key)

    expect(blocked.status).toBe(429)
    expect((await blocked.json()).error).toContain('same number')
  })

  it('counts the per-number cap per destination, not per account', async () => {
    const agent = await setupAgent('pernum-other', HOLD_CENTS * 2)

    await seedHistory(agent.account_id, {
      toNumber: '+5511888880000',
      count: CALL_LIMITS.maxPerNumberPerDay
    })

    expect((await createCall(agent.api_key)).status).toBe(201)
  })

  it('ignores history older than the 24h window', async () => {
    const agent = await setupAgent('pernum-old', HOLD_CENTS * 2)

    await seedHistory(agent.account_id, {
      toNumber: '+5511999990000',
      count: CALL_LIMITS.maxPerNumberPerDay
    })
    await db
      .update(calls)
      .set({ createdAt: new Date(Date.now() - 25 * 60 * 60_000) })
      .where(eq(calls.accountId, agent.account_id))

    expect((await createCall(agent.api_key)).status).toBe(201)
  })

  it('rejects a call past the hourly cap', async () => {
    const agent = await setupAgent('perhour', HOLD_CENTS * 2)

    await seedHistory(agent.account_id, {
      toNumber: '+5511888880000',
      count: CALL_LIMITS.maxPerHour
    })

    const blocked = await createCall(agent.api_key)

    expect(blocked.status).toBe(429)
    expect((await blocked.json()).error).toContain('per hour')
  })
})

describe('screening rejection cooldown', () => {
  const seedRejections = (
    accountId: string,
    category: string,
    count: number,
    createdAt = new Date()
  ) =>
    db.insert(screeningRejections).values(
      Array.from({ length: count }, () => ({
        accountId,
        category,
        createdAt
      }))
    )

  it('pauses an account that keeps tripping the crime categories', async () => {
    const agent = await setupAgent('cooldown', HOLD_CENTS)

    await seedRejections(agent.account_id, 'fraud', SCREENING_REJECTION_LIMIT)

    const blocked = await createCall(agent.api_key)

    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBeTruthy()
    expect(await Ledger.balance(agent.account_id)).toBe(HOLD_CENTS)
  })

  it('still allows an account one rejection short of the limit', async () => {
    const agent = await setupAgent('undercooldown', HOLD_CENTS)

    await seedRejections(
      agent.account_id,
      'secrets',
      SCREENING_REJECTION_LIMIT - 1
    )

    expect((await createCall(agent.api_key)).status).toBe(201)
  })

  it('ignores rejections that have aged out of the window', async () => {
    const agent = await setupAgent('agedcooldown', HOLD_CENTS)

    await seedRejections(
      agent.account_id,
      'threats',
      SCREENING_REJECTION_LIMIT,
      new Date(Date.now() - 25 * 60 * 60_000)
    )

    expect((await createCall(agent.api_key)).status).toBe(201)
  })

  // Impersonation is the easiest rejection to trip by accident, so it costs a
  // refused call and nothing more.
  it('does not count impersonation towards the cooldown', async () => {
    const agent = await setupAgent('impcooldown', HOLD_CENTS)

    await seedRejections(
      agent.account_id,
      'impersonation',
      SCREENING_REJECTION_LIMIT * 2
    )

    expect((await createCall(agent.api_key)).status).toBe(201)
  })

  it('keeps one account’s rejections off another account', async () => {
    const noisy = await setupAgent('noisycooldown', HOLD_CENTS)
    const quiet = await setupAgent('quietcooldown', HOLD_CENTS)

    await seedRejections(noisy.account_id, 'fraud', SCREENING_REJECTION_LIMIT)

    expect((await createCall(noisy.api_key)).status).toBe(429)
    expect((await createCall(quiet.api_key)).status).toBe(201)
  })
})

describe('balance race', () => {
  it('lets exactly one of several concurrent calls take the last hold', async () => {
    const agent = await setupAgent('race', HOLD_CENTS)

    // postgres-js opens connections lazily and the ~25ms that takes serializes
    // the burst, hiding the very race this asserts. Warm the pool first: with
    // the account lock removed, this test drives the balance to -560.
    await Promise.all(
      Array.from({ length: 10 }, () => db.execute(sql`select 1`))
    )

    const results = await Promise.all(
      Array.from({ length: 5 }, () => createCall(agent.api_key))
    )
    const statuses = results.map(response => response.status)

    expect(statuses.filter(code => code === 201)).toHaveLength(1)
    expect(statuses.filter(code => code === 402)).toHaveLength(4)
    expect(await Ledger.balance(agent.account_id)).toBe(0)
  })
})

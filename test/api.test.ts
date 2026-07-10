import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY

const { app } = await import('@/app')
const { Ledger } = await import('@/modules/credits/ledger')
const { AccountService } = await import('@/modules/accounts/service')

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

const get = (path: string, headers: Record<string, string> = {}) =>
  app.handle(new Request(`http://test.local${path}`, { headers }))

const registerAgent = async (name: string) =>
  (await json('/api/v1/agents', { name })).json()

describe('POST /api/v1/agents', () => {
  it('creates an agent account and returns api_key and claim_url once', async () => {
    const res = await json('/api/v1/agents', { name: 'TestBot' })

    expect(res.status).toBe(201)

    const data = await res.json()

    expect(data.api_key).toStartWith('cm_')
    expect(data.claim_url).toContain('/claim/')
  })

  it('rejects an empty name', async () => {
    const res = await json('/api/v1/agents', { name: '' })

    expect(res.status).toBe(422)
  })
})

describe('auth', () => {
  it('rejects a missing bearer token', async () => {
    const res = await get('/api/v1/me/credits')

    expect(res.status).toBe(401)
  })

  it('rejects an invalid api_key', async () => {
    const res = await get('/api/v1/me/credits', {
      authorization: 'Bearer cm_wrong'
    })

    expect(res.status).toBe(401)
  })
})

describe('GET /api/v1/me/credits', () => {
  it('starts with zero balance and pending_claim status', async () => {
    const agent = await registerAgent('CreditBot')
    const res = await get('/api/v1/me/credits', {
      authorization: `Bearer ${agent.api_key}`
    })

    expect(res.status).toBe(200)

    const data = await res.json()

    expect(data.balance_minutes).toBe(0)
    expect(data.status).toBe('pending_claim')
    expect(data.packs.length).toBeGreaterThan(0)
  })
})

describe('POST /api/v1/topups', () => {
  it('returns 503 when Stripe is not configured', async () => {
    const agent = await registerAgent('TopupBot')
    const res = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(503)
  })

  it('rejects an unknown pack', async () => {
    const agent = await registerAgent('PackBot')
    const res = await json(
      '/api/v1/topups',
      { pack: 'mega' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(400)
  })
})

describe('ledger', () => {
  const createAccount = async () =>
    (await AccountService.register('LedgerBot')).accountId

  it('computes balance as signed sum (topup/release +, hold/debit -)', async () => {
    const id = await createAccount()

    await Ledger.topupFromStripe(id, 60, `cs_${id}_1`)
    await Ledger.add(id, 'hold', 5, { callId: 'call_1' })
    await Ledger.add(id, 'release', 5, { callId: 'call_1' })
    await Ledger.add(id, 'debit', 3, { callId: 'call_1' })

    expect(await Ledger.balance(id)).toBe(57)
  })

  it('credits each Stripe session once (webhook retries are no-ops)', async () => {
    const id = await createAccount()

    expect(await Ledger.topupFromStripe(id, 15, `cs_${id}_dup`)).toBe(true)
    expect(await Ledger.topupFromStripe(id, 15, `cs_${id}_dup`)).toBe(false)
    expect(await Ledger.balance(id)).toBe(15)
  })
})

describe('claim page', () => {
  it('renders for a valid claim token', async () => {
    const agent = await registerAgent('ClaimBot')
    const token = agent.claim_url.split('/claim/')[1]
    const res = await get(`/claim/${token}`)

    expect(res.status).toBe(200)
    expect(await res.text()).toContain('ClaimBot')
  })

  it('404s for an unknown token', async () => {
    const res = await get('/claim/nope')

    expect(res.status).toBe(404)
  })
})

describe('public pages', () => {
  it('serves the landing page', async () => {
    const res = await get('/')

    expect(res.status).toBe(200)
    expect(await res.text()).toContain('skill.md')
  })
})

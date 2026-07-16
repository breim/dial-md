import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY

const { app } = await import('@/app')
const { config } = await import('@/config')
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
  (
    await json('/api/v1/agents', {
      name,
      email: `${name.toLowerCase()}@test.local`
    })
  ).json()

describe('POST /api/v1/agents', () => {
  it('creates an agent account and returns api_key and claim_url once', async () => {
    const res = await json('/api/v1/agents', {
      name: 'TestBot',
      email: 'testbot@test.local'
    })

    expect(res.status).toBe(201)

    const data = await res.json()

    expect(data.api_key).toStartWith('dial_')
    expect(data.claim_url).toStartWith(`${config.webUrl}/claim/`)
  })

  it('rejects an empty name', async () => {
    const res = await json('/api/v1/agents', {
      name: '',
      email: 'empty@test.local'
    })

    expect(res.status).toBe(422)
  })

  it('requires an email', async () => {
    const res = await json('/api/v1/agents', { name: 'NoMailBot' })

    expect(res.status).toBe(422)
  })

  it('normalizes the email to lowercase', async () => {
    const agent = await (
      await json('/api/v1/agents', {
        name: 'CaseBot',
        email: 'CaseBot@Test.LOCAL'
      })
    ).json()

    const res = await get('/api/v1/me/credits', {
      authorization: `Bearer ${agent.api_key}`
    })

    expect((await res.json()).email).toBe('casebot@test.local')
  })
})

describe('auth', () => {
  it('rejects a missing bearer token', async () => {
    const res = await get('/api/v1/me/credits')

    expect(res.status).toBe(401)
  })

  it('rejects an invalid api_key', async () => {
    const res = await get('/api/v1/me/credits', {
      authorization: 'Bearer dial_wrong'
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

    expect(data.balance_usd).toBe(0)
    expect(data.status).toBe('pending_claim')
    expect(data.packs.length).toBeGreaterThan(0)
    expect(data.packs[0].credit_usd).toBeGreaterThan(0)
  })
})

describe('POST /api/v1/topups', () => {
  const verifiedAgent = async (name: string) => {
    const agent = await registerAgent(name)

    await AccountService.markEmailVerified(agent.account_id)

    return agent
  }

  it('returns 503 when Stripe is not configured', async () => {
    const agent = await verifiedAgent('TopupBot')
    const res = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(503)
  })

  it('rejects an unknown pack', async () => {
    const agent = await verifiedAgent('PackBot')
    const res = await json(
      '/api/v1/topups',
      { pack: 'mega' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(400)
  })
})

describe('GET /api/v1/me/invoices', () => {
  it('returns an empty list before any purchase', async () => {
    const agent = await registerAgent('InvoiceBot')
    const res = await get('/api/v1/me/invoices', {
      authorization: `Bearer ${agent.api_key}`
    })

    expect(res.status).toBe(200)
    expect((await res.json()).invoices).toEqual([])
  })
})

describe('ledger', () => {
  const createAccount = async () =>
    (await AccountService.register('LedgerBot', 'ledgerbot@test.local'))
      .accountId

  it('computes balance as signed sum (topup/release +, hold/debit -)', async () => {
    const id = await createAccount()

    await Ledger.topupFromStripe(id, 1500, `cs_${id}_1`)
    await Ledger.add(id, 'hold', 140, { callId: 'call_1' })
    await Ledger.add(id, 'release', 140, { callId: 'call_1' })
    await Ledger.add(id, 'debit', 84, { callId: 'call_1' })

    expect(await Ledger.balance(id)).toBe(1416)
  })

  it('credits each Stripe session once (webhook retries are no-ops)', async () => {
    const id = await createAccount()

    expect(await Ledger.topupFromStripe(id, 375, `cs_${id}_dup`)).toBe(true)
    expect(await Ledger.topupFromStripe(id, 375, `cs_${id}_dup`)).toBe(false)
    expect(await Ledger.balance(id)).toBe(375)
  })
})

describe('claim', () => {
  const claimToken = (agent: { claim_url: string }) =>
    agent.claim_url.split('/claim/')[1]

  it('redirects old claim links to the web app', async () => {
    const agent = await registerAgent('ClaimRedirectBot')
    const token = claimToken(agent)
    const res = await get(`/claim/${token}`)

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(`${config.webUrl}/claim/${token}`)
  })

  it('returns the claim summary for a valid token', async () => {
    const agent = await registerAgent('ClaimBot')
    const res = await get(`/api/v1/claim/${claimToken(agent)}`)

    expect(res.status).toBe(200)

    const data = await res.json()

    expect(data.name).toBe('ClaimBot')
    expect(data.status).toBe('pending_claim')
    expect(data.email).toBe('claimbot@test.local')
    expect(data.email_verified).toBe(false)
    expect(data.balance_usd).toBe(0)
    expect(data.packs.length).toBeGreaterThan(0)
    expect(data.packs[0].amount_cents).toBeGreaterThan(0)
  })

  it('404s for an unknown token', async () => {
    const res = await get('/api/v1/claim/nope')

    expect(res.status).toBe(404)
  })

  it('blocks checkout until the email is verified', async () => {
    const agent = await registerAgent('ClaimCheckoutBot')
    const res = await json(`/api/v1/claim/${claimToken(agent)}/checkout`, {
      pack: 'starter'
    })

    expect(res.status).toBe(403)
  })

  it('returns a null portal url before any purchase', async () => {
    const agent = await registerAgent('PortalBot')
    const res = await json(
      `/api/v1/claim/${claimToken(agent)}/billing-portal`,
      {}
    )

    expect(res.status).toBe(200)
    expect((await res.json()).portal_url).toBeNull()
  })
})

describe('public pages', () => {
  it('redirects the root to the web app', async () => {
    const res = await get('/')

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(config.webUrl)
  })

  it('serves skill.md with the API origin rendered', async () => {
    const res = await get('/skill.md')

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toStartWith('text/markdown')

    const body = await res.text()

    expect(body).not.toContain('{{API_ORIGIN}}')
    expect(body).toContain(`BASE="${config.baseUrl}"`)
    expect(body).toContain("the destination country's language")
  })
})

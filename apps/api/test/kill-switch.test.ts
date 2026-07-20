import { afterEach, describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY
delete process.env.KILL_SWITCH

const { app } = await import('@/app')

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

const registerAgent = async (name: string) =>
  (
    await json('/api/v1/agents', {
      name,
      email: `${name.toLowerCase()}@test.local`
    })
  ).json()

afterEach(() => {
  delete process.env.KILL_SWITCH
})

describe('KILL_SWITCH', () => {
  it('blocks top-ups with 503 when set', async () => {
    const agent = await registerAgent('KillTopupBot')

    process.env.KILL_SWITCH = 'true'

    const res = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain('paused')
  })

  it('blocks new calls with 503 when set', async () => {
    const agent = await registerAgent('KillCallBot')

    process.env.KILL_SWITCH = 'true'

    const res = await json(
      '/api/v1/calls',
      { to_number: '+5511999990000', objective: 'Test objective' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain('paused')
  })

  it('blocks the claim page checkout with 503 when set', async () => {
    const agent = await registerAgent('KillClaimBot')
    const token = new URL(agent.claim_url).pathname.split('/').pop()
    const checkout = () =>
      json(`/api/v1/claim/${token}/checkout`, { pack: 'starter' })

    // Without the switch this valid token gets as far as the email gate, so
    // the 503 below is the switch and not a missing-token short circuit.
    expect((await checkout()).status).toBe(403)

    process.env.KILL_SWITCH = 'true'

    const res = await checkout()

    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain('paused')
  })

  it('does not block either endpoint when unset', async () => {
    const agent = await registerAgent('NoKillBot')
    const headers = { authorization: `Bearer ${agent.api_key}` }

    const topup = await json('/api/v1/topups', { pack: 'starter' }, headers)

    expect(topup.status).toBe(403)

    const call = await json(
      '/api/v1/calls',
      { to_number: '+5511999990000', objective: 'Test objective' },
      headers
    )

    expect((await call.json()).error).not.toContain('paused')
  })
})

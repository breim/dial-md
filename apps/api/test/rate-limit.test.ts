import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY

const { app } = await import('@/app')
const { RATE_LIMITS } = await import('@/modules/accounts')

const uid = () => crypto.randomUUID().slice(0, 8)

const post = (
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

const xff = (ip: string) => ({ 'x-forwarded-for': ip })

const limitOf = (rules: typeof RATE_LIMITS.register, by: 'ip' | 'email') => {
  const rule = rules.find(entry => entry.by === by)

  if (!rule) {
    throw new Error(`no ${by} rule configured`)
  }

  return rule.limit
}

describe('registration recipient cap', () => {
  it('blocks after too many registrations for the same email', async () => {
    const email = `bomb-${uid()}@test.local`
    const cap = limitOf(RATE_LIMITS.register, 'email')

    for (let i = 0; i < cap; i++) {
      expect(
        (await post('/api/v1/agents', { name: `Bomb${uid()}`, email })).status
      ).toBe(201)
    }

    const blocked = await post('/api/v1/agents', {
      name: `Bomb${uid()}`,
      email
    })

    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBeTruthy()
  })
})

describe('per-IP cap', () => {
  it('blocks a single IP after too many recovery requests', async () => {
    const ip = `ip-${uid()}`
    const cap = limitOf(RATE_LIMITS.recovery, 'ip')

    for (let i = 0; i < cap; i++) {
      expect(
        (
          await post(
            '/api/v1/recovery',
            { email: `ghost-${uid()}@test.local` },
            xff(ip)
          )
        ).status
      ).toBe(202)
    }

    const blocked = await post(
      '/api/v1/recovery',
      { email: `ghost-${uid()}@test.local` },
      xff(ip)
    )

    expect(blocked.status).toBe(429)
  })

  it('keeps counters isolated per IP', async () => {
    const busy = `ip-${uid()}`
    const fresh = `ip-${uid()}`
    const cap = limitOf(RATE_LIMITS.recovery, 'ip')

    for (let i = 0; i <= cap; i++) {
      await post(
        '/api/v1/recovery',
        { email: `g-${uid()}@test.local` },
        xff(busy)
      )
    }

    const other = await post(
      '/api/v1/recovery',
      { email: `g-${uid()}@test.local` },
      xff(fresh)
    )

    expect(other.status).toBe(202)
  })

  it('does not throttle when the client IP is unknown', async () => {
    const cap = limitOf(RATE_LIMITS.recovery, 'ip')

    for (let i = 0; i < cap + 3; i++) {
      expect(
        (
          await post('/api/v1/recovery', {
            email: `noip-${uid()}@test.local`
          })
        ).status
      ).toBe(202)
    }
  })
})

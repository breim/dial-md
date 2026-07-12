import { describe, expect, it } from 'bun:test'
import { count, eq } from 'drizzle-orm'

process.env.BASE_URL = 'http://test.local'

const { app } = await import('@/app')
const { db } = await import('@/db/client')
const { waitlistSignups } = await import('@/db/schema')

const join = (body: unknown) =>
  app.handle(
    new Request('http://test.local/api/v1/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
  )

const rowsFor = async (email: string) => {
  const [row] = await db
    .select({ total: count() })
    .from(waitlistSignups)
    .where(eq(waitlistSignups.email, email))

  return row.total
}

describe('POST /api/v1/waitlist', () => {
  it('stores a signup and confirms it', async () => {
    const email = `signup-${crypto.randomUUID()}@example.com`
    const res = await join({ email })

    expect(res.status).toBe(201)
    expect((await res.json()).ok).toBe(true)
    expect(await rowsFor(email)).toBe(1)
  })

  it('normalizes case before storing', async () => {
    const unique = crypto.randomUUID()
    const res = await join({ email: `Mixed-${unique}@Example.COM` })

    expect(res.status).toBe(201)
    expect(await rowsFor(`mixed-${unique}@example.com`)).toBe(1)
  })

  it('keeps a repeated signup idempotent', async () => {
    const email = `repeat-${crypto.randomUUID()}@example.com`

    expect((await join({ email })).status).toBe(201)
    expect((await join({ email })).status).toBe(201)
    expect(await rowsFor(email)).toBe(1)
  })

  it('rejects an invalid email', async () => {
    const res = await join({ email: 'not-an-email' })

    expect(res.status).toBe(422)
  })

  it('rejects a missing email', async () => {
    const res = await join({})

    expect(res.status).toBe(422)
  })
})

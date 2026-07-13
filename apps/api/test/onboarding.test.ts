import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'

const { app } = await import('@/app')
const { config } = await import('@/config')

const get = (path: string) =>
  app.handle(new Request(`http://test.local${path}`))

describe('GET /start', () => {
  it('redirects to the web onboarding page', async () => {
    const res = await get('/start')

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(`${config.webUrl}/start`)
  })
})

describe('landing', () => {
  it('links humans to /start', async () => {
    const res = await get('/')

    expect(res.status).toBe(200)
    expect(await res.text()).toContain('/start')
  })
})

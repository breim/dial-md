import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'

const { app } = await import('@/app')

const get = (path: string) =>
  app.handle(new Request(`http://test.local${path}`))

const postForm = (path: string, fields: Record<string, string>) =>
  app.handle(
    new Request(`http://test.local${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString()
    })
  )

describe('GET /start', () => {
  it('renders the account creation form', async () => {
    const res = await get('/start')

    expect(res.status).toBe(200)
    expect(await res.text()).toContain('Criar conta')
  })
})

describe('POST /start', () => {
  it('creates the account and shows the one-time key, claim link and agent prompt', async () => {
    const res = await postForm('/start', {
      name: 'OnboardBot',
      email: 'onboardbot@test.local',
      description: ''
    })

    expect(res.status).toBe(200)

    const page = await res.text()

    expect(page).toContain('OnboardBot')
    expect(page).toContain('export CALLME_MAYBE_API_KEY="cm_')
    expect(page).toContain('/claim/')
    expect(page).toContain('skill.md')
    expect(page).toContain('onboardbot@test.local')
  })

  it('rejects an empty name', async () => {
    const res = await postForm('/start', {
      name: '',
      email: 'x@test.local'
    })

    expect(res.status).toBe(422)
  })

  it('rejects a missing email', async () => {
    const res = await postForm('/start', { name: 'NoMailBot' })

    expect(res.status).toBe(422)
  })
})

describe('landing', () => {
  it('links humans to /start', async () => {
    const res = await get('/')

    expect(res.status).toBe(200)
    expect(await res.text()).toContain('/start')
  })
})

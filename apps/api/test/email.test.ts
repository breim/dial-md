import { afterEach, describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.RESEND_API_KEY
delete process.env.EMAIL_FROM

const { sendEmail } = await import('@/lib/email')

const originalEnv = process.env.NODE_ENV
const originalWarn = console.warn

const captureWarnings = () => {
  const lines: string[] = []

  console.warn = (...args: unknown[]) => {
    lines.push(args.map(arg => JSON.stringify(arg)).join(' '))
  }

  return lines
}

const message = {
  to: 'someone@test.local',
  subject: 'Your Dial.md code: 483920',
  text: 'Your code is 483920. It expires in 15 minutes.'
}

afterEach(() => {
  console.warn = originalWarn
  process.env.NODE_ENV = originalEnv
})

describe('sendEmail with no transport configured', () => {
  it('logs the full message in development so the code is readable', async () => {
    process.env.NODE_ENV = 'development'

    const lines = captureWarnings()

    expect(await sendEmail(message)).toBe(false)
    expect(lines.join('\n')).toContain('483920')
  })

  it('never logs the code outside development', async () => {
    process.env.NODE_ENV = 'production'

    const lines = captureWarnings()

    expect(await sendEmail(message)).toBe(false)

    const logged = lines.join('\n')

    expect(logged).not.toContain('483920')
    expect(logged).not.toContain(message.text)
    expect(logged).toContain('someone@test.local')
  })

  it('stays silent under test', async () => {
    process.env.NODE_ENV = 'test'

    const lines = captureWarnings()

    expect(await sendEmail(message)).toBe(false)
    expect(lines).toHaveLength(0)
  })
})

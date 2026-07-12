import { config } from '@/config'

const RESEND_URL = 'https://api.resend.com/emails'

export interface EmailMessage {
  to: string
  subject: string
  text: string
}

export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const { apiKey, from } = config.resend

  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('email transport not configured, skipping send:', message)
    }

    return false
  }

  try {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text
      })
    })

    if (!response.ok) {
      console.error(
        `email send failed: ${response.status} ${await response.text()}`
      )

      return false
    }

    return true
  } catch (error) {
    console.error('email send failed:', error)

    return false
  }
}

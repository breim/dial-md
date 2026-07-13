import { createHmac, timingSafeEqual } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'

import { config } from '@/config'
import { db } from '@/db/client'
import { calls } from '@/db/schema'
import { attachXaiCall } from '@/providers/xai-session'

// Standard Webhooks scheme: HMAC-SHA256 over `${id}.${timestamp}.${body}`,
// base64-encoded, sent as space-separated "v1,<signature>" entries.
export function verifyXaiSignature(
  secret: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  body: string
): boolean {
  const { id, timestamp, signature } = headers

  if (!id || !timestamp || !signature) {
    return false
  }

  const key = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice(6), 'base64')
    : Buffer.from(secret)
  const expected = Buffer.from(
    createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest()
  )

  return signature.split(' ').some(entry => {
    const received = Buffer.from(entry.split(',')[1] ?? '', 'base64')

    return (
      received.length === expected.length && timingSafeEqual(received, expected)
    )
  })
}

type SipHeaders =
  Record<string, string> | Array<{ name?: string; value?: string }>

export function extractDialmdCallId(
  sipHeaders: SipHeaders | undefined
): string | null {
  if (!sipHeaders) {
    return null
  }

  if (Array.isArray(sipHeaders)) {
    const header = sipHeaders.find(
      entry => entry.name?.toLowerCase() === 'x-dialmd-call-id'
    )

    return header?.value ?? null
  }

  const key = Object.keys(sipHeaders).find(
    name => name.toLowerCase() === 'x-dialmd-call-id'
  )

  return key ? sipHeaders[key] : null
}

interface IncomingCallPayload {
  type?: string
  data?: {
    call_id?: string
    sip_headers?: SipHeaders
  }
}

export const xaiWebhookRoutes = new Elysia().post(
  '/webhooks/xai',
  async ({ body, headers, status }) => {
    const secret = config.xai.webhookSecret

    if (!secret) {
      return status(503, { error: 'xAI webhook not configured' })
    }

    const verified = verifyXaiSignature(
      secret,
      {
        id: headers['webhook-id'],
        timestamp: headers['webhook-timestamp'],
        signature: headers['webhook-signature']
      },
      body
    )

    if (!verified) {
      return status(401, { error: 'Invalid signature' })
    }

    const event = JSON.parse(body) as IncomingCallPayload

    if (event.type === 'realtime.call.incoming' && event.data?.call_id) {
      const callId = attachXaiCall(
        event.data.call_id,
        extractDialmdCallId(event.data.sip_headers)
      )

      if (callId) {
        await db
          .update(calls)
          .set({ providerSessionId: event.data.call_id })
          .where(eq(calls.id, callId))
      }
    }

    return { received: true }
  },
  { parse: 'text', body: t.String() }
)

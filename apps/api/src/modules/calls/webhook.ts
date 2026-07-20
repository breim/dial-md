import { createHmac, timingSafeEqual } from 'node:crypto'

import { Elysia, t } from 'elysia'

import { config } from '@/config'
import { CallService } from '@/modules/calls/service'
import { askSupervisor } from '@/modules/calls/supervisor'

// Header format: "t=<unix_ts>,v0=<hmac_sha256_hex of `${t}.${body}`>"
function verifySignature(body: string, header: string | undefined) {
  const secret = config.elevenlabs.webhookSecret

  // Unsigned requests are accepted only outside production. This endpoint
  // settles calls and reaches askSupervisor, so an open door here would let
  // anyone forge a settlement or speak into a live call.
  if (!secret) {
    return process.env.NODE_ENV !== 'production'
  }

  if (!header) {
    return false
  }

  const params = new Map(
    header.split(',').map(part => part.split('=') as [string, string])
  )
  const timestamp = params.get('t')
  const signature = params.get('v0')

  if (!timestamp || !signature) {
    return false
  }

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex')
  const received = Buffer.from(signature)
  const wanted = Buffer.from(expected)

  return received.length === wanted.length && timingSafeEqual(received, wanted)
}

interface PostCallPayload {
  type?: string
  data?: {
    conversation_id?: string
    transcript?: unknown
    metadata?: { call_duration_secs?: number }
  }
}

export const elevenLabsWebhookRoutes = new Elysia()
  .post(
    '/webhooks/elevenlabs',
    async ({ body, headers, status }) => {
      if (!verifySignature(body, headers['elevenlabs-signature'])) {
        return status(401, { error: 'Invalid signature' })
      }

      const event = JSON.parse(body) as PostCallPayload
      const conversationId = event.data?.conversation_id

      if (event.type === 'post_call_transcription' && conversationId) {
        await CallService.settle({
          providerCallId: conversationId,
          durationSecs: event.data?.metadata?.call_duration_secs ?? 0,
          transcript: event.data?.transcript
        })
      }

      return { received: true }
    },
    { parse: 'text', body: t.String() }
  )
  .post(
    '/webhooks/elevenlabs/tools/ask-supervisor',
    async ({ body, status }) => {
      const call = await CallService.findById(body.call_id)

      if (!call || call.status !== 'in_progress') {
        return status(404, { error: 'No active call with this id' })
      }

      return { answer: await askSupervisor(call.id, body.question) }
    },
    {
      body: t.Object({
        call_id: t.String(),
        question: t.String({ minLength: 1, maxLength: 1000 })
      })
    }
  )

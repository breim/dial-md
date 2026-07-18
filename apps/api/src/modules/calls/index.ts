import { Elysia, t } from 'elysia'

import { config } from '@/config'
import {
  BLOCKED_PREFIXES,
  defaultLanguageFor,
  resolveRegion
} from '@/modules/calls/regions'
import type { Call } from '@/modules/calls/service'
import {
  CallService,
  InsufficientCreditsError,
  NoProviderError
} from '@/modules/calls/service'
import { auth } from '@/plugins/auth'

const callResource = (call: Call) => ({
  call_id: call.id,
  status: call.status,
  provider: call.provider,
  to_number: call.toNumber,
  region: call.region,
  objective: call.objective,
  language: call.language,
  max_duration_minutes: call.maxDurationMinutes,
  minutes_charged: call.minutesCharged,
  cost_usd: call.costUsdCents === null ? null : call.costUsdCents / 100,
  outcome: call.outcome,
  transcript: call.transcript,
  created_at: call.createdAt,
  ended_at: call.endedAt
})

const createCallBody = t.Object({
  to_number: t.String({
    pattern: '^\\+[1-9][0-9]{7,14}$',
    error:
      'to_number must be a real E.164 number: "+" followed by 8-15 digits, ' +
      'e.g. +5511999990000. Spaces, dashes, dots and parentheses are stripped ' +
      'automatically. Masked digits (like "*") are rejected — if you only have ' +
      'a masked number, ask your human for the full one.'
  }),
  objective: t.String({ minLength: 1, maxLength: 1000 }),
  context: t.Optional(t.String({ maxLength: 2000 })),
  language: t.Optional(t.String({ minLength: 2, maxLength: 10 })),
  max_duration_minutes: t.Optional(t.Number({ minimum: 1, maximum: 30 })),
  expects_keypad: t.Optional(t.Boolean())
})

export const callRoutes = new Elysia({ prefix: '/api/v1' })
  .use(auth)
  .post(
    '/calls',
    async ({ account, body, status }) => {
      if (config.killSwitch) {
        return status(503, {
          error:
            'New calls are temporarily paused by the operator. Try again later.'
        })
      }

      if (BLOCKED_PREFIXES.some(prefix => body.to_number.startsWith(prefix))) {
        return status(422, { error: 'This destination number is blocked' })
      }

      const region = resolveRegion(body.to_number)

      if (!region) {
        return status(422, {
          error:
            'This destination is not supported. Supported: US & Canada, Europe (EEA), Brazil, India'
        })
      }

      try {
        const call = await CallService.create(account, {
          toNumber: body.to_number,
          region,
          objective: body.objective,
          context: body.context,
          language: body.language ?? defaultLanguageFor(body.to_number),
          maxDurationMinutes: body.max_duration_minutes ?? 5,
          expectsKeypad: body.expects_keypad
        })

        return status(201, {
          ...callResource(call),
          instructions:
            'Poll GET /api/v1/calls/{call_id} for the result and ' +
            'GET /api/v1/calls/{call_id}/events for live events. If a ' +
            '"question" event appears, reply via POST /api/v1/calls/{call_id}/answers.'
        })
      } catch (error) {
        if (error instanceof InsufficientCreditsError) {
          return status(402, {
            error: error.message,
            action: 'Top up via POST /api/v1/topups and retry'
          })
        }

        if (error instanceof NoProviderError) {
          return status(503, { error: error.message })
        }

        return status(502, { error: 'Voice provider failed to start the call' })
      }
    },
    {
      requireAgent: true,
      body: createCallBody,
      transform({ body }) {
        if (typeof body?.to_number === 'string') {
          body.to_number = body.to_number.replace(/[\s().-]/g, '')
        }
      }
    }
  )
  .get(
    '/calls/:id',
    async ({ account, params, status }) => {
      const call = await CallService.findForAccount(params.id, account.id)

      if (!call) {
        return status(404, { error: 'Call not found' })
      }

      return callResource(await CallService.reconcile(call))
    },
    { requireAgent: true }
  )
  .get(
    '/calls/:id/events',
    async ({ account, params, query, status }) => {
      const call = await CallService.findForAccount(params.id, account.id)

      if (!call) {
        return status(404, { error: 'Call not found' })
      }

      await CallService.reconcile(call)

      const events = await CallService.events(call.id, query.since ?? 0)

      return {
        events: events.map(event => ({
          seq: event.seq,
          type: event.type,
          payload: event.payload,
          created_at: event.createdAt
        }))
      }
    },
    {
      requireAgent: true,
      query: t.Object({ since: t.Optional(t.Number()) })
    }
  )
  .post(
    '/calls/:id/steer',
    async ({ account, params, body, status }) => {
      const call = await CallService.findForAccount(params.id, account.id)

      if (!call) {
        return status(404, { error: 'Call not found' })
      }

      if (call.status !== 'in_progress') {
        return status(409, { error: `Call is ${call.status}, not in_progress` })
      }

      const steered = await CallService.steer(call, body.guidance)

      if (!steered) {
        return status(409, {
          error: `Provider "${call.provider}" does not support mid-call steering`
        })
      }

      return status(202, { accepted: true })
    },
    {
      requireAgent: true,
      body: t.Object({ guidance: t.String({ minLength: 1, maxLength: 500 }) })
    }
  )
  .delete(
    '/calls/:id',
    async ({ account, params, status }) => {
      const call = await CallService.findForAccount(params.id, account.id)

      if (!call) {
        return status(404, { error: 'Call not found' })
      }

      if (call.status === 'queued' || call.status === 'in_progress') {
        return status(409, {
          error: `Call is ${call.status} — data can only be deleted after the call ends`
        })
      }

      await CallService.scrub(call.id)

      return {
        deleted: true,
        retained:
          'Billing records only (minutes_charged, cost_usd); the number, objective, context, transcript, outcome and events are gone'
      }
    },
    { requireAgent: true }
  )
  .post(
    '/calls/:id/answers',
    async ({ account, params, body, status }) => {
      const call = await CallService.findForAccount(params.id, account.id)

      if (!call) {
        return status(404, { error: 'Call not found' })
      }

      const event = await CallService.emit(call.id, 'answer', {
        answer: body.answer
      })

      return status(201, { seq: event.seq })
    },
    {
      requireAgent: true,
      body: t.Object({ answer: t.String({ minLength: 1, maxLength: 1000 }) })
    }
  )

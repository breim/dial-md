import { Elysia, t } from 'elysia'

import { config } from '@/config'
import {
  CallLimitError,
  NumberSuppressedError,
  assertNotInScreeningCooldown,
  assertNumberNotSuppressed,
  recordScreeningRejection
} from '@/modules/calls/limits'
import {
  ObjectiveRejectedError,
  ScreenUnavailableError,
  screenAnswer,
  screenObjective
} from '@/modules/calls/screen'
import {
  defaultLanguageFor,
  isBlockedDestination,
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

function mapCreateCallError(error: unknown): {
  code: number
  body: Record<string, unknown>
} {
  if (error instanceof ObjectiveRejectedError) {
    return {
      code: 422,
      body: { error: error.message, category: error.category }
    }
  }

  if (error instanceof NumberSuppressedError) {
    return { code: 422, body: { error: error.message } }
  }

  if (error instanceof CallLimitError) {
    return {
      code: 429,
      body: {
        error: error.message,
        retry_after_seconds: error.retryAfterSeconds
      }
    }
  }

  if (error instanceof InsufficientCreditsError) {
    return {
      code: 402,
      body: {
        error: error.message,
        action: 'Top up via POST /api/v1/topups and retry'
      }
    }
  }

  if (
    error instanceof ScreenUnavailableError ||
    error instanceof NoProviderError
  ) {
    return { code: 503, body: { error: error.message } }
  }

  return {
    code: 502,
    body: { error: 'Voice provider failed to start the call' }
  }
}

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
    async ({ account, body, status, set }) => {
      if (config.killSwitch) {
        return status(503, {
          error:
            'New calls are temporarily paused by the operator. Try again later.'
        })
      }

      if (isBlockedDestination(body.to_number)) {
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
        // Both run before screening so a number that can no longer be called,
        // and an account already in cooldown, never cost a screening call.
        await assertNumberNotSuppressed(account.id, body.to_number)
        await assertNotInScreeningCooldown(account.id)
        await screenObjective(body.objective, body.context)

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
        if (error instanceof ObjectiveRejectedError) {
          await recordScreeningRejection(account.id, error.category)
        }

        if (error instanceof CallLimitError) {
          set.headers['retry-after'] = String(error.retryAfterSeconds)
        }

        const { code, body } = mapCreateCallError(error)

        return status(code, body)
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

      // Screened here rather than in askSupervisor: the voice agent is waiting
      // on a live call with a 20s budget, and a rejected answer simply never
      // becomes an event — the call falls back to NO_ANSWER_FALLBACK, which is
      // already the safe path for a supervisor who did not reply.
      try {
        await screenAnswer(body.answer)
      } catch (error) {
        if (error instanceof ObjectiveRejectedError) {
          await recordScreeningRejection(account.id, error.category)

          return status(422, {
            error: error.message,
            category: error.category
          })
        }

        if (error instanceof ScreenUnavailableError) {
          return status(503, { error: error.message })
        }

        throw error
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

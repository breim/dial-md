import { and, asc, eq, gt, lt, ne } from 'drizzle-orm'

import { db } from '@/db/client'
import { callEvents, calls } from '@/db/schema'
import type { Account } from '@/modules/accounts/service'
import type {
  ProviderCallStatus,
  StartCallInput
} from '@/modules/calls/provider'
import { providerRegistry } from '@/modules/calls/registry'
import { Ledger } from '@/modules/credits/ledger'

export type Call = typeof calls.$inferSelect
export type CallEvent = typeof callEvents.$inferSelect

export type CreateCallInput = Omit<StartCallInput, 'callId'>

export class InsufficientCreditsError extends Error {}

export class NoProviderError extends Error {}

interface SettleInput {
  providerCallId: string
  durationSecs: number
  transcript?: unknown
  outcome?: unknown
}

const ANSWER_POLL_INTERVAL_MS = 1_000
const RECONCILE_THROTTLE_MS = 15_000
const SWEEP_MIN_AGE_MS = 60_000
const ZOMBIE_GRACE_MS = 10 * 60_000

export const reconcileLastCheck = new Map<string, number>()

export abstract class CallService {
  static async create(account: Account, input: CreateCallInput): Promise<Call> {
    const provider = providerRegistry.pick(input.language)

    if (!provider) {
      throw new NoProviderError(
        `No voice provider available for ${input.language}`
      )
    }

    const call = await db.transaction(async tx => {
      const balance = await Ledger.balance(account.id, tx)

      if (balance < input.maxDurationMinutes) {
        throw new InsufficientCreditsError(
          `Balance of ${balance} min cannot cover a hold of ${input.maxDurationMinutes} min`
        )
      }

      const [created] = await tx
        .insert(calls)
        .values({ accountId: account.id, provider: provider.id, ...input })
        .returning()

      await Ledger.add(account.id, 'hold', input.maxDurationMinutes, {
        callId: created.id,
        executor: tx
      })

      return created
    })

    try {
      const { providerCallId } = await provider.startCall({
        callId: call.id,
        ...input
      })
      const [started] = await db
        .update(calls)
        .set({ providerCallId, status: 'in_progress' })
        .where(eq(calls.id, call.id))
        .returning()

      await CallService.emit(call.id, 'call_started', { provider: provider.id })

      return started
    } catch (error) {
      await Ledger.add(account.id, 'release', input.maxDurationMinutes, {
        callId: call.id
      })
      await db
        .update(calls)
        .set({ status: 'failed', endedAt: new Date() })
        .where(eq(calls.id, call.id))

      throw error
    }
  }

  static async findById(callId: string): Promise<Call | null> {
    const [call] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, callId))
      .limit(1)

    return call ?? null
  }

  static async findForAccount(
    callId: string,
    accountId: string
  ): Promise<Call | null> {
    const [call] = await db
      .select()
      .from(calls)
      .where(and(eq(calls.id, callId), eq(calls.accountId, accountId)))
      .limit(1)

    return call ?? null
  }

  static async events(callId: string, since = 0): Promise<CallEvent[]> {
    return db
      .select()
      .from(callEvents)
      .where(and(eq(callEvents.callId, callId), gt(callEvents.seq, since)))
      .orderBy(asc(callEvents.seq))
  }

  static async emit(callId: string, type: string, payload?: unknown) {
    const [event] = await db
      .insert(callEvents)
      .values({ callId, type, payload })
      .returning()

    return event
  }

  static async steer(call: Call, guidance: string) {
    const provider = providerRegistry.get(call.provider)

    if (!provider?.steer || !call.providerCallId) {
      return false
    }

    await provider.steer(call.providerCallId, guidance)
    await CallService.emit(call.id, 'steer', { guidance })

    return true
  }

  static async settle(input: SettleInput): Promise<Call | null> {
    const minutesCharged = Math.max(1, Math.ceil(input.durationSecs / 60))

    return db.transaction(async tx => {
      const [settled] = await tx
        .update(calls)
        .set({
          status: 'completed',
          minutesCharged,
          transcript: input.transcript ?? null,
          outcome: input.outcome ?? null,
          endedAt: new Date()
        })
        .where(
          and(
            eq(calls.providerCallId, input.providerCallId),
            ne(calls.status, 'completed'),
            ne(calls.status, 'failed')
          )
        )
        .returning()

      if (!settled) {
        return null
      }

      await Ledger.add(
        settled.accountId,
        'release',
        settled.maxDurationMinutes,
        {
          callId: settled.id,
          executor: tx
        }
      )
      await Ledger.add(settled.accountId, 'debit', minutesCharged, {
        callId: settled.id,
        executor: tx
      })
      await tx.insert(callEvents).values({
        callId: settled.id,
        type: 'call_ended',
        payload: { minutesCharged }
      })

      return settled
    })
  }

  static async fail(callId: string, reason: string): Promise<Call | null> {
    return db.transaction(async tx => {
      const [failed] = await tx
        .update(calls)
        .set({ status: 'failed', endedAt: new Date() })
        .where(and(eq(calls.id, callId), eq(calls.status, 'in_progress')))
        .returning()

      if (!failed) {
        return null
      }

      await Ledger.add(failed.accountId, 'release', failed.maxDurationMinutes, {
        callId: failed.id,
        executor: tx
      })
      await tx
        .insert(callEvents)
        .values({ callId: failed.id, type: 'call_failed', payload: { reason } })

      return failed
    })
  }

  static async reconcile(call: Call): Promise<Call> {
    if (call.status !== 'in_progress' || !call.providerCallId) {
      return call
    }

    const lastCheck = reconcileLastCheck.get(call.id) ?? 0

    if (Date.now() - lastCheck < RECONCILE_THROTTLE_MS) {
      return call
    }

    reconcileLastCheck.set(call.id, Date.now())

    const provider = providerRegistry.get(call.provider)
    const status = await provider
      ?.getStatus?.(call.providerCallId)
      .catch(() => null)

    return CallService.applyProviderStatus(
      call,
      call.providerCallId,
      status ?? null
    )
  }

  private static async applyProviderStatus(
    call: Call,
    providerCallId: string,
    status: ProviderCallStatus | null
  ): Promise<Call> {
    if (status?.state === 'done') {
      reconcileLastCheck.delete(call.id)

      const settled = await CallService.settle({
        providerCallId,
        durationSecs: status.durationSecs ?? 0,
        transcript: status.transcript,
        outcome: status.outcome
      })

      return settled ?? call
    }

    if (status?.state === 'failed') {
      reconcileLastCheck.delete(call.id)

      return (
        (await CallService.fail(call.id, 'provider_reported_failure')) ?? call
      )
    }

    if (status?.answered) {
      await CallService.emitOnce(call.id, 'call_answered')
    }

    const hardCapMs =
      call.createdAt.getTime() +
      call.maxDurationMinutes * 60_000 +
      ZOMBIE_GRACE_MS

    if (Date.now() > hardCapMs) {
      reconcileLastCheck.delete(call.id)

      return (await CallService.fail(call.id, 'no_settlement_timeout')) ?? call
    }

    return call
  }

  static async sweepInProgressCalls() {
    const cutoff = new Date(Date.now() - SWEEP_MIN_AGE_MS)
    const stale = await db
      .select()
      .from(calls)
      .where(and(eq(calls.status, 'in_progress'), lt(calls.createdAt, cutoff)))

    for (const call of stale) {
      await CallService.reconcile(call)
    }
  }

  private static async emitOnce(callId: string, type: string) {
    const existing = await db
      .select({ seq: callEvents.seq })
      .from(callEvents)
      .where(and(eq(callEvents.callId, callId), eq(callEvents.type, type)))
      .limit(1)

    if (existing.length === 0) {
      await CallService.emit(callId, type)
    }
  }

  static async awaitAnswer(
    callId: string,
    afterSeq: number,
    timeoutMs: number
  ): Promise<string | null> {
    const deadline = Date.now() + timeoutMs

    while (Date.now() < deadline) {
      const events = await CallService.events(callId, afterSeq)
      const answer = events.find(event => event.type === 'answer')

      if (answer) {
        return (answer.payload as { answer?: string })?.answer ?? null
      }

      await Bun.sleep(ANSWER_POLL_INTERVAL_MS)
    }

    return null
  }
}

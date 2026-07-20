import { and, asc, eq, gt, inArray, isNull, lt, ne } from 'drizzle-orm'

import { db } from '@/db/client'
import { accounts, callEvents, calls } from '@/db/schema'
import type { Account } from '@/modules/accounts/service'
import { assertWithinCallLimits, suppressNumber } from '@/modules/calls/limits'
import { gradeCall } from '@/modules/calls/outcome'
import type {
  CallOutcome,
  ProviderCallStatus,
  StartCallInput
} from '@/modules/calls/provider'
import { providerRegistry } from '@/modules/calls/registry'
import type { Region } from '@/modules/calls/regions'
import { RATE_USD_CENTS_PER_MINUTE } from '@/modules/calls/regions'
import { Ledger } from '@/modules/credits/ledger'

export type Call = typeof calls.$inferSelect
export type CallEvent = typeof callEvents.$inferSelect

export type CreateCallInput = Omit<StartCallInput, 'callId'> & {
  expectsKeypad?: boolean
}

export class InsufficientCreditsError extends Error {}

export class NoProviderError extends Error {}

interface SettleInput {
  providerCallId: string
  durationSecs: number
  transcript?: unknown
  outcome?: CallOutcome
}

const ANSWER_POLL_INTERVAL_MS = 1_000
const RECONCILE_THROTTLE_MS = 15_000
const SWEEP_MIN_AGE_MS = 60_000
const ZOMBIE_GRACE_MS = 10 * 60_000
// Generous next to a startCall round trip: the only rows this catches are
// those whose process died mid-dial, and reclaiming one early would release
// the hold of a call that is about to connect.
const QUEUED_GRACE_MS = 5 * 60_000
const CALL_DATA_RETENTION_MS = 365 * 24 * 60 * 60_000
const SCRUB_PLACEHOLDER = '[deleted]'

export const reconcileLastCheck = new Map<string, number>()

const usdCents = (minutes: number, region: Region) =>
  minutes * RATE_USD_CENTS_PER_MINUTE[region]

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`

export abstract class CallService {
  static async create(
    account: Account,
    { expectsKeypad, ...input }: CreateCallInput
  ): Promise<Call> {
    const provider = providerRegistry.pick(input.language, input.region, {
      dtmf: expectsKeypad
    })

    if (!provider) {
      throw new NoProviderError(
        expectsKeypad
          ? `No keypad-capable voice provider available for ${input.language} calls to this destination — keypad menus are currently supported in pt, en and es`
          : `No voice provider available for ${input.language} calls to this destination`
      )
    }

    const holdCents = usdCents(input.maxDurationMinutes, input.region)

    const call = await db.transaction(async tx => {
      // Balance is a SUM over ledger_entry, so there is no row to lock and a
      // concurrent create would read the same balance and take a second hold.
      // Locking the account row serializes every create for this account.
      await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.id, account.id))
        .for('update')

      await assertWithinCallLimits(tx, account.id, input.toNumber)

      const balance = await Ledger.balance(account.id, tx)

      if (balance < holdCents) {
        throw new InsufficientCreditsError(
          `Balance of ${dollars(balance)} cannot cover a hold of ${dollars(holdCents)} (${input.maxDurationMinutes} min at ${dollars(RATE_USD_CENTS_PER_MINUTE[input.region])}/min)`
        )
      }

      const [created] = await tx
        .insert(calls)
        .values({ accountId: account.id, provider: provider.id, ...input })
        .returning()

      await Ledger.add(account.id, 'hold', holdCents, {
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
      await Ledger.add(account.id, 'release', holdCents, {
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

  static async settle(input: SettleInput): Promise<Call | null> {
    const settled = await CallService.persistSettlement(input)

    return settled && CallService.grade(settled)
  }

  // Outside the settlement transaction on purpose: grading is a network
  // call and must never hold the row lock open.
  private static async grade(call: Call): Promise<Call> {
    const graded = call.outcome ? call : await CallService.persistGrade(call)
    const outcome = graded.outcome as CallOutcome | null

    // Best-effort, like grading itself: a provider outage leaves the outcome
    // null and the opt-out undetected. The per-number daily cap is what still
    // bounds the damage when that happens.
    if (outcome?.do_not_call_requested) {
      await suppressNumber(graded.accountId, graded.toNumber, graded.id)
      await CallService.emitOnce(graded.id, 'do_not_call')
    }

    return graded
  }

  private static async persistGrade(call: Call): Promise<Call> {
    const outcome = await gradeCall(call)

    if (!outcome) {
      return call
    }

    await db.update(calls).set({ outcome }).where(eq(calls.id, call.id))

    return { ...call, outcome }
  }

  private static async persistSettlement(
    input: SettleInput
  ): Promise<Call | null> {
    const billableMinutes = Math.max(1, Math.ceil(input.durationSecs / 60))

    return db.transaction(async tx => {
      // Conditional spreads: an absent field must not erase a transcript or
      // outcome already persisted while the call was live.
      const [settled] = await tx
        .update(calls)
        .set({
          status: 'completed',
          ...(input.transcript !== undefined && {
            transcript: input.transcript
          }),
          ...(input.outcome !== undefined && { outcome: input.outcome }),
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

      // Never debit past the hold. Only the xAI leg carries a carrier-side
      // TimeLimit; an ElevenLabs overrun would otherwise settle for more than
      // was reserved and push the balance negative.
      const minutesCharged = Math.min(
        billableMinutes,
        settled.maxDurationMinutes
      )
      const costUsdCents = usdCents(minutesCharged, settled.region)

      await tx
        .update(calls)
        .set({ minutesCharged, costUsdCents })
        .where(eq(calls.id, settled.id))

      await Ledger.add(
        settled.accountId,
        'release',
        usdCents(settled.maxDurationMinutes, settled.region),
        {
          callId: settled.id,
          executor: tx
        }
      )
      await Ledger.add(settled.accountId, 'debit', costUsdCents, {
        callId: settled.id,
        executor: tx
      })
      await tx.insert(callEvents).values({
        callId: settled.id,
        type: 'call_ended',
        payload: { minutesCharged, costUsdCents }
      })

      return { ...settled, minutesCharged, costUsdCents }
    })
  }

  static async fail(callId: string, reason: string): Promise<Call | null> {
    return db.transaction(async tx => {
      const [failed] = await tx
        .update(calls)
        .set({ status: 'failed', endedAt: new Date() })
        .where(
          and(
            eq(calls.id, callId),
            inArray(calls.status, ['queued', 'in_progress'])
          )
        )
        .returning()

      if (!failed) {
        return null
      }

      await Ledger.add(
        failed.accountId,
        'release',
        usdCents(failed.maxDurationMinutes, failed.region),
        {
          callId: failed.id,
          executor: tx
        }
      )
      await tx
        .insert(callEvents)
        .values({ callId: failed.id, type: 'call_failed', payload: { reason } })

      return failed
    })
  }

  // GDPR erasure: removes the personal data of a call (number, objective,
  // context, transcript, outcome, event payloads) while keeping the billing
  // fields the ledger references.
  static async scrub(callId: string) {
    await db.transaction(async tx => {
      await tx
        .update(calls)
        .set({
          toNumber: SCRUB_PLACEHOLDER,
          objective: SCRUB_PLACEHOLDER,
          context: null,
          transcript: null,
          outcome: null,
          scrubbedAt: new Date()
        })
        .where(eq(calls.id, callId))
      await tx.delete(callEvents).where(eq(callEvents.callId, callId))
    })
  }

  static async sweepExpiredCallData() {
    const cutoff = new Date(Date.now() - CALL_DATA_RETENTION_MS)
    const expired = await db
      .select({ id: calls.id })
      .from(calls)
      .where(and(lt(calls.createdAt, cutoff), isNull(calls.scrubbedAt)))

    for (const { id } of expired) {
      await CallService.scrub(id)
    }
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

  // The hold commits before startCall returns, so a process that dies in that
  // window leaves a queued row holding credit that nothing else reclaims:
  // reconcile, fail and the in-progress sweep all keyed on in_progress.
  static async sweepQueuedCalls() {
    const cutoff = new Date(Date.now() - QUEUED_GRACE_MS)
    const stranded = await db
      .select({ id: calls.id })
      .from(calls)
      .where(and(eq(calls.status, 'queued'), lt(calls.createdAt, cutoff)))

    for (const { id } of stranded) {
      await CallService.fail(id, 'never_started')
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

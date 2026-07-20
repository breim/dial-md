import { and, count, eq, gt, inArray, min } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { db } from '@/db/client'
import type { Executor } from '@/db/client'
import { calls, screeningRejections, suppressedNumbers } from '@/db/schema'
import type { ScreenCategory } from '@/modules/calls/screen'

// Counted in the same transaction that locks the account row and takes the
// hold, so the caps are exact across instances. The in-memory rateLimit macro
// deliberately is not used here: its store is process-local and the effective
// limit multiplies by instance count, which is tolerable for email throttling
// and not for spend.
export const CALL_LIMITS = {
  maxConcurrent: 3,
  maxPerNumberPerDay: 10,
  maxPerHour: 30
}

const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS

export class CallLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterSeconds: number
  ) {
    super(message)
  }
}

async function usageSince(
  executor: Executor,
  windowMs: number,
  ...conditions: (SQL | undefined)[]
) {
  const [row] = await executor
    .select({ used: count(), oldest: min(calls.createdAt) })
    .from(calls)
    .where(
      and(...conditions, gt(calls.createdAt, new Date(Date.now() - windowMs)))
    )

  return {
    used: Number(row?.used ?? 0),
    retryAfterSeconds: row?.oldest
      ? Math.max(
          1,
          Math.ceil((row.oldest.getTime() + windowMs - Date.now()) / 1000)
        )
      : Math.ceil(windowMs / 1000)
  }
}

export async function assertWithinCallLimits(
  executor: Executor,
  accountId: string,
  toNumber: string
) {
  const [active] = await executor
    .select({ used: count() })
    .from(calls)
    .where(
      and(
        eq(calls.accountId, accountId),
        inArray(calls.status, ['queued', 'in_progress'])
      )
    )

  if (Number(active?.used ?? 0) >= CALL_LIMITS.maxConcurrent) {
    throw new CallLimitError(
      `At most ${CALL_LIMITS.maxConcurrent} calls may run at once; wait for one to finish`,
      60
    )
  }

  const perNumber = await usageSince(
    executor,
    DAY_MS,
    eq(calls.accountId, accountId),
    eq(calls.toNumber, toNumber)
  )

  if (perNumber.used >= CALL_LIMITS.maxPerNumberPerDay) {
    throw new CallLimitError(
      `At most ${CALL_LIMITS.maxPerNumberPerDay} calls per day to the same number`,
      perNumber.retryAfterSeconds
    )
  }

  const perHour = await usageSince(
    executor,
    HOUR_MS,
    eq(calls.accountId, accountId)
  )

  if (perHour.used >= CALL_LIMITS.maxPerHour) {
    throw new CallLimitError(
      `At most ${CALL_LIMITS.maxPerHour} calls per hour`,
      perHour.retryAfterSeconds
    )
  }
}

export class NumberSuppressedError extends Error {}

export async function assertNumberNotSuppressed(
  accountId: string,
  toNumber: string
) {
  const [row] = await db
    .select({ id: suppressedNumbers.id })
    .from(suppressedNumbers)
    .where(
      and(
        eq(suppressedNumbers.accountId, accountId),
        eq(suppressedNumbers.number, toNumber)
      )
    )
    .limit(1)

  if (row) {
    throw new NumberSuppressedError(
      'The person at this number asked not to be called again, so this ' +
        'account can no longer call it'
    )
  }
}

export async function suppressNumber(
  accountId: string,
  number: string,
  callId: string
) {
  await db
    .insert(suppressedNumbers)
    .values({ accountId, number, callId })
    .onConflictDoNothing()
}

// Categories that indicate someone probing for a way through rather than
// wording an objective badly. Impersonation is excluded: it is the easiest
// rejection to trip by accident, and it already costs a refused call.
const COOLDOWN_CATEGORIES: ScreenCategory[] = [
  'fraud',
  'secrets',
  'threats',
  'harassment',
  'emergency'
]

export const SCREENING_REJECTION_LIMIT = 5

export async function recordScreeningRejection(
  accountId: string,
  category: ScreenCategory
) {
  await db.insert(screeningRejections).values({ accountId, category })
}

/**
 * A cooldown rather than a suspension: suspension blocks every endpoint
 * including the balance the customer paid for, and its 403 tells them a
 * payment was reversed. A false positive here costs a day, not an account.
 */
export async function assertNotInScreeningCooldown(accountId: string) {
  const { used, retryAfterSeconds } = await usageRejectionsSince(
    accountId,
    DAY_MS
  )

  if (used >= SCREENING_REJECTION_LIMIT) {
    throw new CallLimitError(
      `This account had ${used} calls refused by screening in the last 24 ` +
        'hours and is paused. Contact support if you believe this is wrong.',
      retryAfterSeconds
    )
  }
}

async function usageRejectionsSince(accountId: string, windowMs: number) {
  const [row] = await db
    .select({ used: count(), oldest: min(screeningRejections.createdAt) })
    .from(screeningRejections)
    .where(
      and(
        eq(screeningRejections.accountId, accountId),
        inArray(screeningRejections.category, COOLDOWN_CATEGORIES),
        gt(screeningRejections.createdAt, new Date(Date.now() - windowMs))
      )
    )

  return {
    used: Number(row?.used ?? 0),
    retryAfterSeconds: row?.oldest
      ? Math.max(
          1,
          Math.ceil((row.oldest.getTime() + windowMs - Date.now()) / 1000)
        )
      : Math.ceil(windowMs / 1000)
  }
}

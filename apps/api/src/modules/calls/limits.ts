import { and, count, eq, gt, inArray, min } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import type { Executor } from '@/db/client'
import { calls } from '@/db/schema'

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

import { eq, sql } from 'drizzle-orm'

import type { Executor } from '@/db/client'
import { db } from '@/db/client'
import { ledgerEntries } from '@/db/schema'

export type EntryType = 'topup' | 'hold' | 'release' | 'debit'

interface AddOptions {
  callId?: string
  executor?: Executor
}

export abstract class Ledger {
  /**
   * Credits a Stripe payment. Idempotent: the unique constraint on
   * stripe_session_id makes redelivered webhooks a no-op.
   * @returns true if credited, false if the session was already processed.
   */
  static async topupFromStripe(
    accountId: string,
    amountUsdCents: number,
    stripeSessionId: string
  ): Promise<boolean> {
    const inserted = await db
      .insert(ledgerEntries)
      .values({ accountId, type: 'topup', amountUsdCents, stripeSessionId })
      .onConflictDoNothing({ target: ledgerEntries.stripeSessionId })
      .returning({ id: ledgerEntries.id })

    return inserted.length > 0
  }

  static async add(
    accountId: string,
    type: EntryType,
    amountUsdCents: number,
    options: AddOptions = {}
  ) {
    const executor = options.executor ?? db

    await executor
      .insert(ledgerEntries)
      .values({ accountId, type, amountUsdCents, callId: options.callId })
  }

  static async balance(
    accountId: string,
    executor: Executor = db
  ): Promise<number> {
    const [row] = await executor
      .select({
        balance: sql<number>`coalesce(sum(
          case when ${ledgerEntries.type} in ('topup', 'release')
            then ${ledgerEntries.amountUsdCents}
            else -${ledgerEntries.amountUsdCents}
          end
        ), 0)`
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.accountId, accountId))

    return Number(row?.balance ?? 0)
  }
}

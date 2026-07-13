import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

import { and, desc, eq, isNull, lt } from 'drizzle-orm'

import { db } from '@/db/client'
import { verificationCodes } from '@/db/schema'

export type VerificationPurpose = 'email_verify' | 'key_rotation' | 'recovery'

export type IssueResult =
  { ok: true; code: string } | { ok: false; reason: 'cooldown' }

export type VerifyResult =
  | { ok: true }
  | {
      ok: false
      reason: 'not_found' | 'expired' | 'too_many_attempts' | 'wrong_code'
    }

interface Scope {
  accountId?: string
  email?: string
  purpose: VerificationPurpose
}

const CODE_TTL_MS = 15 * 60_000
const COOLDOWN_MS = 60_000
const MAX_ATTEMPTS = 5
const STALE_CODE_AGE_MS = 24 * 60 * 60_000

const hashCode = (code: string) =>
  createHash('sha256').update(code).digest('hex')

// Codes are scoped per account when one is known; recovery codes belong to
// the email itself, so two accounts sharing an email never interfere.
const scopeCondition = (scope: Scope) =>
  and(
    scope.accountId
      ? eq(verificationCodes.accountId, scope.accountId)
      : eq(verificationCodes.email, scope.email ?? ''),
    eq(verificationCodes.purpose, scope.purpose)
  )

export abstract class VerificationService {
  static async issue(target: Scope & { email: string }): Promise<IssueResult> {
    const [latest] = await db
      .select({ createdAt: verificationCodes.createdAt })
      .from(verificationCodes)
      .where(scopeCondition(target))
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1)

    if (latest && Date.now() - latest.createdAt.getTime() < COOLDOWN_MS) {
      return { ok: false, reason: 'cooldown' }
    }

    await db
      .update(verificationCodes)
      .set({ consumedAt: new Date() })
      .where(and(scopeCondition(target), isNull(verificationCodes.consumedAt)))

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0')

    await db.insert(verificationCodes).values({
      accountId: target.accountId,
      email: target.email,
      purpose: target.purpose,
      codeHash: hashCode(code),
      expiresAt: new Date(Date.now() + CODE_TTL_MS)
    })

    return { ok: true, code }
  }

  static async verify(target: Scope & { code: string }): Promise<VerifyResult> {
    const [row] = await db
      .select()
      .from(verificationCodes)
      .where(and(scopeCondition(target), isNull(verificationCodes.consumedAt)))
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1)

    if (!row) {
      return { ok: false, reason: 'not_found' }
    }

    if (row.expiresAt.getTime() < Date.now()) {
      return { ok: false, reason: 'expired' }
    }

    if (row.attempts >= MAX_ATTEMPTS) {
      return { ok: false, reason: 'too_many_attempts' }
    }

    await db
      .update(verificationCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(verificationCodes.id, row.id))

    const received = Buffer.from(hashCode(target.code))
    const wanted = Buffer.from(row.codeHash)

    if (
      received.length !== wanted.length ||
      !timingSafeEqual(received, wanted)
    ) {
      return { ok: false, reason: 'wrong_code' }
    }

    await db
      .update(verificationCodes)
      .set({ consumedAt: new Date() })
      .where(eq(verificationCodes.id, row.id))

    return { ok: true }
  }

  // Codes carry emails and stay useful only briefly past expiry (to report
  // "expired" instead of "not_found"), so stale rows are deleted daily.
  static async sweepStaleCodes() {
    const cutoff = new Date(Date.now() - STALE_CODE_AGE_MS)

    await db
      .delete(verificationCodes)
      .where(lt(verificationCodes.expiresAt, cutoff))
  }
}

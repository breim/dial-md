import { createHash, randomBytes } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { config } from '@/config'
import { db } from '@/db/client'
import { accounts } from '@/db/schema'
import { sendEmail } from '@/lib/email'
import { emailVerifyEmail } from '@/modules/verification/emails'
import { VerificationService } from '@/modules/verification/service'

export interface Account {
  id: string
  name: string
  email: string | null
  emailVerifiedAt: Date | null
  stripeCustomerId: string | null
  status: 'pending_claim' | 'active' | 'suspended'
  createdAt: Date
}

const accountColumns = {
  id: accounts.id,
  name: accounts.name,
  email: accounts.email,
  emailVerifiedAt: accounts.emailVerifiedAt,
  stripeCustomerId: accounts.stripeCustomerId,
  status: accounts.status,
  createdAt: accounts.createdAt
}

// Only the SHA-256 hash is stored: a database leak does not expose keys.
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

const generateApiKey = () => `dial_${randomBytes(24).toString('base64url')}`

const generateClaimToken = () => randomBytes(16).toString('base64url')

const buildClaimUrl = (claimToken: string) =>
  `${config.webUrl}/claim/${claimToken}`

export abstract class AccountService {
  static async register(name: string, email: string, description?: string) {
    const apiKey = generateApiKey()
    const claimToken = generateClaimToken()
    const [account] = await db
      .insert(accounts)
      .values({
        name,
        email,
        description,
        apiKeyHash: hashKey(apiKey),
        claimToken
      })
      .returning({ id: accounts.id })

    const issued = await VerificationService.issue({
      accountId: account.id,
      email,
      purpose: 'email_verify'
    })

    if (issued.ok) {
      await sendEmail({ to: email, ...emailVerifyEmail(name, issued.code) })
    }

    return {
      accountId: account.id,
      apiKey,
      claimUrl: buildClaimUrl(claimToken)
    }
  }

  static async findByApiKey(key: string): Promise<Account | null> {
    const [account] = await db
      .select(accountColumns)
      .from(accounts)
      .where(eq(accounts.apiKeyHash, hashKey(key)))
      .limit(1)

    return account ?? null
  }

  static async findByClaimToken(token: string): Promise<Account | null> {
    const [account] = await db
      .select(accountColumns)
      .from(accounts)
      .where(eq(accounts.claimToken, token))
      .limit(1)

    return account ?? null
  }

  static async findById(id: string): Promise<Account | null> {
    const [account] = await db
      .select(accountColumns)
      .from(accounts)
      .where(eq(accounts.id, id))
      .limit(1)

    return account ?? null
  }

  static async findByEmail(email: string): Promise<Account[]> {
    return db
      .select(accountColumns)
      .from(accounts)
      .where(eq(accounts.email, email))
  }

  static async setEmail(id: string, email: string) {
    await db
      .update(accounts)
      .set({ email, emailVerifiedAt: null })
      .where(eq(accounts.id, id))
  }

  static async markEmailVerified(id: string) {
    await db
      .update(accounts)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(accounts.id, id))
  }

  static async setStripeCustomerId(id: string, stripeCustomerId: string) {
    await db
      .update(accounts)
      .set({ stripeCustomerId })
      .where(eq(accounts.id, id))
  }

  static async rotateApiKey(id: string): Promise<string> {
    const apiKey = generateApiKey()

    await db
      .update(accounts)
      .set({ apiKeyHash: hashKey(apiKey) })
      .where(eq(accounts.id, id))

    return apiKey
  }

  static async rotateClaimToken(id: string): Promise<string> {
    const claimToken = generateClaimToken()

    await db.update(accounts).set({ claimToken }).where(eq(accounts.id, id))

    return buildClaimUrl(claimToken)
  }

  static async activate(id: string) {
    await db
      .update(accounts)
      .set({ status: 'active' })
      .where(eq(accounts.id, id))
  }

  // Set on a chargeback: the payment behind this account's credit was
  // reversed, so it stops placing calls until a human looks at it.
  static async suspend(id: string) {
    await db
      .update(accounts)
      .set({ status: 'suspended' })
      .where(eq(accounts.id, id))
  }
}

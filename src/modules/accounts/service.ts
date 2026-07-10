import { createHash, randomBytes } from 'node:crypto'

import { eq } from 'drizzle-orm'

import { config } from '@/config'
import { db } from '@/db/client'
import { accounts } from '@/db/schema'

export interface Account {
  id: string
  name: string
  status: 'pending_claim' | 'active'
  createdAt: Date
}

const accountColumns = {
  id: accounts.id,
  name: accounts.name,
  status: accounts.status,
  createdAt: accounts.createdAt
}

// Only the SHA-256 hash is stored: a database leak does not expose keys.
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

export abstract class AccountService {
  static async register(name: string, description?: string) {
    const apiKey = `cm_${randomBytes(24).toString('base64url')}`
    const claimToken = randomBytes(16).toString('base64url')
    const [account] = await db
      .insert(accounts)
      .values({ name, description, apiKeyHash: hashKey(apiKey), claimToken })
      .returning({ id: accounts.id })

    return {
      accountId: account.id,
      apiKey,
      claimUrl: `${config.baseUrl}/claim/${claimToken}`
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

  static async activate(id: string) {
    await db
      .update(accounts)
      .set({ status: 'active' })
      .where(eq(accounts.id, id))
  }
}

import { createHash } from 'node:crypto'

import { describe, expect, it } from 'bun:test'

import type { VerificationPurpose } from '@/modules/verification/service'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY
delete process.env.RESEND_API_KEY

const { app } = await import('@/app')
const { db } = await import('@/db/client')
const { accounts, verificationCodes } = await import('@/db/schema')
const { AccountService } = await import('@/modules/accounts/service')
const { VerificationService } = await import('@/modules/verification/service')
const { and, eq } = await import('drizzle-orm')

const json = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
) =>
  app.handle(
    new Request(`http://test.local${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    })
  )

const get = (path: string, headers: Record<string, string> = {}) =>
  app.handle(new Request(`http://test.local${path}`, { headers }))

const registerAgent = async (name: string, email?: string) =>
  (
    await json('/api/v1/agents', {
      name,
      email: email ?? `${name.toLowerCase()}@test.local`
    })
  ).json()

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex')

interface Scope {
  accountId?: string
  email: string
  purpose: VerificationPurpose
}

const plantCode = (scope: Scope, code: string, expiresAt?: Date) =>
  db.insert(verificationCodes).values({
    accountId: scope.accountId,
    email: scope.email,
    purpose: scope.purpose,
    codeHash: sha256(code),
    expiresAt: expiresAt ?? new Date(Date.now() + 15 * 60_000)
  })

const liftCooldown = (scope: Scope) =>
  db
    .update(verificationCodes)
    .set({ createdAt: new Date(Date.now() - 61_000) })
    .where(
      and(
        scope.accountId
          ? eq(verificationCodes.accountId, scope.accountId)
          : eq(verificationCodes.email, scope.email),
        eq(verificationCodes.purpose, scope.purpose)
      )
    )

const auth = (apiKey: string) => ({ authorization: `Bearer ${apiKey}` })

// The dev database persists across runs; unique emails keep the 60s reissue
// cooldown of a previous run from bleeding into this one.
const uniqueEmail = (prefix: string) =>
  `${prefix}-${crypto.randomUUID().slice(0, 8)}@test.local`

describe('code issuance', () => {
  it('issues a hashed six-digit code that verifies exactly once', async () => {
    const scope: Scope = { email: uniqueEmail('once'), purpose: 'recovery' }
    const issued = await VerificationService.issue(scope)

    if (!issued.ok) {
      throw new Error('expected issue to succeed')
    }

    expect(issued.code).toMatch(/^\d{6}$/)

    const [row] = await db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.email, scope.email))

    expect(row.codeHash).not.toBe(issued.code)
    expect(row.codeHash).toBe(sha256(issued.code))

    expect(
      await VerificationService.verify({ ...scope, code: issued.code })
    ).toEqual({ ok: true })
    expect(
      await VerificationService.verify({ ...scope, code: issued.code })
    ).toEqual({ ok: false, reason: 'not_found' })
  })

  it('enforces the reissue cooldown until it ages out', async () => {
    const scope: Scope = {
      email: uniqueEmail('cooldown'),
      purpose: 'recovery'
    }

    expect((await VerificationService.issue(scope)).ok).toBe(true)
    expect(await VerificationService.issue(scope)).toEqual({
      ok: false,
      reason: 'cooldown'
    })

    await liftCooldown(scope)

    expect((await VerificationService.issue(scope)).ok).toBe(true)
  })
})

describe('code reissue', () => {
  it('invalidates the previous code when a new one is issued', async () => {
    const scope: Scope = { email: uniqueEmail('reissue'), purpose: 'recovery' }
    const first = await VerificationService.issue(scope)

    await liftCooldown(scope)

    const second = await VerificationService.issue(scope)

    if (!first.ok || !second.ok) {
      throw new Error('expected both issues to succeed')
    }

    expect(
      (await VerificationService.verify({ ...scope, code: first.code })).ok
    ).toBe(false)
    expect(
      await VerificationService.verify({ ...scope, code: second.code })
    ).toEqual({ ok: true })
  })
})

describe('code limits', () => {
  it('locks the code after five wrong attempts', async () => {
    const scope: Scope = {
      email: uniqueEmail('attempts'),
      purpose: 'recovery'
    }

    await plantCode(scope, '123456')

    for (let attempt = 0; attempt < 5; attempt++) {
      expect(
        await VerificationService.verify({ ...scope, code: '000000' })
      ).toEqual({ ok: false, reason: 'wrong_code' })
    }

    expect(
      await VerificationService.verify({ ...scope, code: '123456' })
    ).toEqual({ ok: false, reason: 'too_many_attempts' })
  })

  it('rejects expired codes', async () => {
    const scope: Scope = { email: uniqueEmail('expired'), purpose: 'recovery' }

    await plantCode(scope, '123456', new Date(Date.now() - 1000))

    expect(
      await VerificationService.verify({ ...scope, code: '123456' })
    ).toEqual({ ok: false, reason: 'expired' })
  })
})

describe('code scoping', () => {
  it('scopes codes per account so shared emails never interfere', async () => {
    const email = uniqueEmail('shared')
    const first = await registerAgent('SharedOne', email)
    const second = await registerAgent('SharedTwo', email)

    await plantCode(
      { accountId: first.account_id, email, purpose: 'email_verify' },
      '111111'
    )
    await plantCode(
      { accountId: second.account_id, email, purpose: 'email_verify' },
      '222222'
    )

    expect(
      (
        await VerificationService.verify({
          accountId: first.account_id,
          purpose: 'email_verify',
          code: '222222'
        })
      ).ok
    ).toBe(false)
    expect(
      await VerificationService.verify({
        accountId: first.account_id,
        purpose: 'email_verify',
        code: '111111'
      })
    ).toEqual({ ok: true })
    expect(
      await VerificationService.verify({
        accountId: second.account_id,
        purpose: 'email_verify',
        code: '222222'
      })
    ).toEqual({ ok: true })
  })
})

describe('registration', () => {
  it('issues an email_verify code at registration', async () => {
    const agent = await registerAgent('CodeOnRegisterBot')
    const rows = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.accountId, agent.account_id),
          eq(verificationCodes.purpose, 'email_verify')
        )
      )

    expect(rows.length).toBe(1)
    expect(rows[0].email).toBe('codeonregisterbot@test.local')
  })
})

describe('POST /api/v1/me/email/verify', () => {
  it('verifies via the API and unlocks topups', async () => {
    const agent = await registerAgent('VerifyBot')

    const blocked = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      auth(agent.api_key)
    )

    expect(blocked.status).toBe(403)

    await plantCode(
      {
        accountId: agent.account_id,
        email: 'verifybot@test.local',
        purpose: 'email_verify'
      },
      '654321'
    )

    const verified = await json(
      '/api/v1/me/email/verify',
      { code: '654321' },
      auth(agent.api_key)
    )

    expect(verified.status).toBe(200)
    expect(await verified.json()).toEqual({ verified: true })

    const credits = await (
      await get('/api/v1/me/credits', auth(agent.api_key))
    ).json()

    expect(credits.email_verified).toBe(true)

    const unlocked = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      auth(agent.api_key)
    )

    expect(unlocked.status).toBe(503)
  })

  it('maps wrong codes and missing emails to actionable errors', async () => {
    const agent = await registerAgent('WrongCodeBot')

    await plantCode(
      {
        accountId: agent.account_id,
        email: 'wrongcodebot@test.local',
        purpose: 'email_verify'
      },
      '654321'
    )

    const wrong = await json(
      '/api/v1/me/email/verify',
      { code: '000000' },
      auth(agent.api_key)
    )

    expect(wrong.status).toBe(400)
    expect((await wrong.json()).error).toBe('Wrong code.')

    await db
      .update(accounts)
      .set({ email: null })
      .where(eq(accounts.id, agent.account_id))

    const noEmail = await json(
      '/api/v1/me/email/verify',
      { code: '654321' },
      auth(agent.api_key)
    )

    expect(noEmail.status).toBe(400)
    expect((await noEmail.json()).error).toContain('POST /api/v1/me/email')
  })
})

describe('POST /api/v1/me/email', () => {
  it('changes an unverified email, resends under cooldown rules, and locks once verified', async () => {
    const agent = await registerAgent('ChangeBot')

    const tooSoon = await json(
      '/api/v1/me/email',
      { email: 'fixed@test.local' },
      auth(agent.api_key)
    )

    expect(tooSoon.status).toBe(429)

    await liftCooldown({
      accountId: agent.account_id,
      email: 'changebot@test.local',
      purpose: 'email_verify'
    })

    const changed = await json(
      '/api/v1/me/email',
      { email: 'Fixed@Test.Local' },
      auth(agent.api_key)
    )

    expect(changed.status).toBe(200)

    const credits = await (
      await get('/api/v1/me/credits', auth(agent.api_key))
    ).json()

    expect(credits.email).toBe('fixed@test.local')
    expect(credits.email_verified).toBe(false)

    await AccountService.markEmailVerified(agent.account_id)

    const locked = await json(
      '/api/v1/me/email',
      { email: 'other@test.local' },
      auth(agent.api_key)
    )

    expect(locked.status).toBe(409)
  })
})

describe('payment gate', () => {
  it('gates topups differently for legacy accounts without email', async () => {
    const agent = await registerAgent('LegacyBot')

    await db
      .update(accounts)
      .set({ email: null })
      .where(eq(accounts.id, agent.account_id))

    const res = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      auth(agent.api_key)
    )

    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('Email required before payments.')
  })
})

describe('claim verification', () => {
  it('reports the email as unverified until the code is confirmed', async () => {
    const agent = await registerAgent('ClaimVerifyBot')
    const token = agent.claim_url.split('/claim/')[1]

    const before = await (await get(`/api/v1/claim/${token}`)).json()

    expect(before.email_verified).toBe(false)

    expect(
      (await json(`/api/v1/claim/${token}/checkout`, { pack: 'starter' }))
        .status
    ).toBe(403)

    expect(
      (await json(`/api/v1/claim/${token}/verify-email`, { code: '000000' }))
        .status
    ).toBe(400)

    await plantCode(
      {
        accountId: agent.account_id,
        email: 'claimverifybot@test.local',
        purpose: 'email_verify'
      },
      '135790'
    )

    const confirmed = await json(`/api/v1/claim/${token}/verify-email`, {
      code: '135790'
    })

    expect(confirmed.status).toBe(200)
    expect(await confirmed.json()).toEqual({ verified: true })

    const after = await (await get(`/api/v1/claim/${token}`)).json()

    expect(after.email_verified).toBe(true)

    const unlocked = await json(`/api/v1/claim/${token}/checkout`, {
      pack: 'starter'
    })

    expect(unlocked.status).toBe(503)
  })
})

describe('api-key rotation', () => {
  it('requires a verified email, then rotates via emailed code', async () => {
    const agent = await registerAgent('RotateBot')

    expect(
      (await json('/api/v1/me/api-key/rotate', {}, auth(agent.api_key))).status
    ).toBe(403)

    await AccountService.markEmailVerified(agent.account_id)

    const requested = await json(
      '/api/v1/me/api-key/rotate',
      {},
      auth(agent.api_key)
    )

    expect(requested.status).toBe(202)

    await plantCode(
      {
        accountId: agent.account_id,
        email: 'rotatebot@test.local',
        purpose: 'key_rotation'
      },
      '246810'
    )

    const confirmed = await json(
      '/api/v1/me/api-key/rotate/confirm',
      { code: '246810' },
      auth(agent.api_key)
    )

    expect(confirmed.status).toBe(200)

    const { api_key: newKey } = await confirmed.json()

    expect(newKey).toStartWith('dial_')
    expect(newKey).not.toBe(agent.api_key)
    expect((await get('/api/v1/me/credits', auth(newKey))).status).toBe(200)
    expect((await get('/api/v1/me/credits', auth(agent.api_key))).status).toBe(
      401
    )
  })
})

describe('recovery request', () => {
  it('answers 202 for unknown emails without issuing codes', async () => {
    const ghost = uniqueEmail('ghost')
    const res = await json('/api/v1/recovery', { email: ghost })

    expect(res.status).toBe(202)

    const rows = await db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.email, ghost))

    expect(rows.length).toBe(0)
  })
})

describe('recovery confirm', () => {
  it('rotates only the chosen account and burns the code once', async () => {
    const email = uniqueEmail('owner')
    const first = await registerAgent('RecoverOne', email)
    const second = await registerAgent('RecoverTwo', email)

    await AccountService.markEmailVerified(first.account_id)
    await AccountService.markEmailVerified(second.account_id)

    expect((await json('/api/v1/recovery', { email })).status).toBe(202)

    await plantCode({ email, purpose: 'recovery' }, '112233')

    const wrongAccount = await json('/api/v1/recovery/confirm', {
      email,
      code: '112233',
      account_id: 'not-an-account'
    })

    expect(wrongAccount.status).toBe(400)

    const confirmed = await json('/api/v1/recovery/confirm', {
      email,
      code: '112233',
      account_id: first.account_id
    })

    expect(confirmed.status).toBe(200)

    const { api_key: newKey } = await confirmed.json()

    expect((await get('/api/v1/me/credits', auth(newKey))).status).toBe(200)
    expect((await get('/api/v1/me/credits', auth(first.api_key))).status).toBe(
      401
    )

    const reused = await json('/api/v1/recovery/confirm', {
      email,
      code: '112233',
      account_id: second.account_id
    })

    expect(reused.status).toBe(400)
    expect((await get('/api/v1/me/credits', auth(second.api_key))).status).toBe(
      200
    )
  })

  it('rotates the claim link too, invalidating the old one', async () => {
    const email = uniqueEmail('claimrecover')
    const agent = await registerAgent('ClaimRecoverBot', email)

    await AccountService.markEmailVerified(agent.account_id)

    const oldToken = agent.claim_url.split('/claim/')[1]

    await json('/api/v1/recovery', { email })
    await plantCode({ email, purpose: 'recovery' }, '445566')

    const confirmed = await json('/api/v1/recovery/confirm', {
      email,
      code: '445566',
      account_id: agent.account_id
    })

    expect(confirmed.status).toBe(200)

    const newToken = (await confirmed.json()).claim_url.split('/claim/')[1]

    expect(newToken).not.toBe(oldToken)
    expect((await get(`/api/v1/claim/${oldToken}`)).status).toBe(404)
    expect((await get(`/api/v1/claim/${newToken}`)).status).toBe(200)
  })
})

describe('stale code sweep', () => {
  it('deletes codes long past expiry and keeps recently expired ones', async () => {
    const stale: Scope = { email: uniqueEmail('stale'), purpose: 'recovery' }
    const recent: Scope = { email: uniqueEmail('recent'), purpose: 'recovery' }

    await plantCode(stale, '111111', new Date(Date.now() - 25 * 60 * 60_000))
    await plantCode(recent, '222222', new Date(Date.now() - 60 * 60_000))

    await VerificationService.sweepStaleCodes()

    const staleRows = await db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.email, stale.email))
    const recentRows = await db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.email, recent.email))

    expect(staleRows).toHaveLength(0)
    expect(recentRows).toHaveLength(1)
  })
})

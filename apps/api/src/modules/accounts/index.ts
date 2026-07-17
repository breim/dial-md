import { Elysia, t } from 'elysia'

import { sendEmail } from '@/lib/email'
import { AccountService } from '@/modules/accounts/service'
import {
  emailVerifyEmail,
  keyRotationEmail,
  recoveryEmail
} from '@/modules/verification/emails'
import { VerificationService } from '@/modules/verification/service'
import { auth } from '@/plugins/auth'
import { rateLimit, type RateRule } from '@/plugins/rate-limit'

const RATE_WINDOW_MS = 15 * 60_000

export const RATE_LIMITS = {
  register: [
    { name: 'register-email', by: 'email', limit: 5, windowMs: RATE_WINDOW_MS },
    { name: 'register-ip', by: 'ip', limit: 20, windowMs: RATE_WINDOW_MS }
  ],
  recovery: [
    { name: 'recovery-email', by: 'email', limit: 5, windowMs: RATE_WINDOW_MS },
    { name: 'recovery-ip', by: 'ip', limit: 15, windowMs: RATE_WINDOW_MS }
  ],
  emailChange: [
    { name: 'email-change-ip', by: 'ip', limit: 10, windowMs: RATE_WINDOW_MS }
  ],
  keyRotation: [
    { name: 'key-rotation-ip', by: 'ip', limit: 10, windowMs: RATE_WINDOW_MS }
  ]
} satisfies Record<string, RateRule[]>

const ROTATED_KEY_NOTICE =
  'Save it now, it is shown only once: export it as DIAL_API_KEY and update ' +
  '~/.config/dial/credentials.json. The old key no longer works.'

const RECOVERED_NOTICE =
  'Save both now, each is shown only once. The old api_key and the old ' +
  'claim_url stop working. Export the new api_key as DIAL_API_KEY (and ' +
  'update ~/.config/dial/credentials.json), and send the new claim_url ' +
  'to your human.'

const verifyFailure = (
  reason: 'not_found' | 'expired' | 'too_many_attempts' | 'wrong_code',
  retryAction: string
) => {
  if (reason === 'too_many_attempts') {
    return {
      code: 429 as const,
      error: `Too many wrong attempts. ${retryAction}`
    }
  }

  if (reason === 'wrong_code') {
    return { code: 400 as const, error: 'Wrong code.' }
  }

  return {
    code: 400 as const,
    error: `Code expired or not found. ${retryAction}`
  }
}

export const accountRoutes = new Elysia({ prefix: '/api/v1' })
  .use(auth)
  .use(rateLimit)
  .model({
    createAgent: t.Object({
      name: t.String({ minLength: 1, maxLength: 80 }),
      description: t.Optional(t.String({ maxLength: 500 })),
      email: t.String({ format: 'email', maxLength: 254 })
    }),
    emailBody: t.Object({
      email: t.String({ format: 'email', maxLength: 254 })
    }),
    codeBody: t.Object({ code: t.String({ pattern: '^[0-9]{6}$' }) })
  })
  .post(
    '/agents',
    async ({ body, status }) => {
      const { accountId, apiKey, claimUrl } = await AccountService.register(
        body.name,
        body.email.trim().toLowerCase(),
        body.description
      )

      return status(201, {
        account_id: accountId,
        api_key: apiKey,
        claim_url: claimUrl,
        important:
          'Save your api_key now - it is shown only once and NEVER send it to any other domain. ' +
          'Export it as DIAL_API_KEY and write it to ~/.config/dial/credentials.json (see skill.md step 1). ' +
          'A verification code was emailed to your human; payments stay blocked until it is ' +
          'confirmed (they enter it on the claim_url page, or you POST /api/v1/me/email/verify ' +
          'with it). Give the claim_url to your human: that is where they buy credits to ' +
          'activate this account.'
      })
    },
    { body: 'createAgent', rateLimit: RATE_LIMITS.register }
  )
  .post(
    '/me/email',
    async ({ account, body, status }) => {
      if (account.emailVerifiedAt) {
        return status(409, {
          error: 'Email already verified. Changing it is not supported yet.'
        })
      }

      const email = body.email.trim().toLowerCase()

      if (email !== account.email) {
        await AccountService.setEmail(account.id, email)
      }

      const issued = await VerificationService.issue({
        accountId: account.id,
        email,
        purpose: 'email_verify'
      })

      if (!issued.ok) {
        return status(429, {
          error: 'Code recently sent. Wait 60 seconds and retry.'
        })
      }

      await sendEmail({
        to: email,
        ...emailVerifyEmail(account.name, issued.code)
      })

      return { message: `Verification code sent to ${email}` }
    },
    {
      requireAgent: true,
      body: 'emailBody',
      rateLimit: RATE_LIMITS.emailChange
    }
  )
  .post(
    '/me/email/verify',
    async ({ account, body, status }) => {
      if (account.emailVerifiedAt) {
        return { verified: true }
      }

      if (!account.email) {
        return status(400, {
          error: 'No email on file. POST /api/v1/me/email first.'
        })
      }

      const result = await VerificationService.verify({
        accountId: account.id,
        purpose: 'email_verify',
        code: body.code
      })

      if (!result.ok) {
        const failure = verifyFailure(
          result.reason,
          'Request a new code via POST /api/v1/me/email.'
        )

        return status(failure.code, { error: failure.error })
      }

      await AccountService.markEmailVerified(account.id)

      return { verified: true }
    },
    { requireAgent: true, body: 'codeBody' }
  )
  .post(
    '/me/api-key/rotate',
    async ({ account, status }) => {
      if (!account.email || !account.emailVerifiedAt) {
        return status(403, {
          error:
            'Verified email required. Set and verify one via POST /api/v1/me/email.'
        })
      }

      const issued = await VerificationService.issue({
        accountId: account.id,
        email: account.email,
        purpose: 'key_rotation'
      })

      if (!issued.ok) {
        return status(429, {
          error: 'Code recently sent. Wait 60 seconds and retry.'
        })
      }

      await sendEmail({
        to: account.email,
        ...keyRotationEmail(account.name, issued.code)
      })

      return status(202, {
        message: `Code sent to ${account.email}. Confirm with POST /api/v1/me/api-key/rotate/confirm.`
      })
    },
    { requireAgent: true, rateLimit: RATE_LIMITS.keyRotation }
  )
  .post(
    '/me/api-key/rotate/confirm',
    async ({ account, body, status }) => {
      const result = await VerificationService.verify({
        accountId: account.id,
        purpose: 'key_rotation',
        code: body.code
      })

      if (!result.ok) {
        const failure = verifyFailure(
          result.reason,
          'Request a new code via POST /api/v1/me/api-key/rotate.'
        )

        return status(failure.code, { error: failure.error })
      }

      const apiKey = await AccountService.rotateApiKey(account.id)

      return { api_key: apiKey, important: ROTATED_KEY_NOTICE }
    },
    { requireAgent: true, body: 'codeBody' }
  )
  .post(
    '/recovery',
    async ({ body, status }) => {
      const email = body.email.trim().toLowerCase()
      const recoverable = (await AccountService.findByEmail(email)).filter(
        account => account.emailVerifiedAt
      )

      if (recoverable.length > 0) {
        const issued = await VerificationService.issue({
          email,
          purpose: 'recovery'
        })

        if (issued.ok) {
          void sendEmail({
            to: email,
            ...recoveryEmail(
              recoverable.map(account => ({
                id: account.id,
                name: account.name
              })),
              issued.code
            )
          })
        }
      }

      return status(202, {
        message:
          'If a recoverable account exists for this email, a code was sent.'
      })
    },
    { body: 'emailBody', rateLimit: RATE_LIMITS.recovery }
  )
  .post(
    '/recovery/confirm',
    async ({ body, status }) => {
      const email = body.email.trim().toLowerCase()
      const account = await AccountService.findById(body.account_id)

      if (!account || account.email !== email || !account.emailVerifiedAt) {
        return status(400, { error: 'Invalid code or account' })
      }

      const result = await VerificationService.verify({
        email,
        purpose: 'recovery',
        code: body.code
      })

      if (!result.ok) {
        return status(400, { error: 'Invalid code or account' })
      }

      const apiKey = await AccountService.rotateApiKey(account.id)
      const claimUrl = await AccountService.rotateClaimToken(account.id)

      return {
        account_id: account.id,
        api_key: apiKey,
        claim_url: claimUrl,
        important: RECOVERED_NOTICE
      }
    },
    {
      body: t.Object({
        email: t.String({ format: 'email', maxLength: 254 }),
        code: t.String({ pattern: '^[0-9]{6}$' }),
        account_id: t.String()
      })
    }
  )

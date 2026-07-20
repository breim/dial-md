import { Elysia, t } from 'elysia'

import { config } from '@/config'
import { AccountService } from '@/modules/accounts/service'
import { Billing } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'
import { PACKS } from '@/modules/credits/packs'
import { VerificationService } from '@/modules/verification/service'

const INVALID_CODE_ERROR =
  'Invalid or expired code. Check the most recent email and try again. ' +
  'If it expired, ask your agent to resend it (POST /api/v1/me/email).'

export const claimRoutes = new Elysia()
  .get('/claim/success', ({ redirect }) =>
    redirect(`${config.webUrl}/claim/success`)
  )
  .get('/claim/cancelled', ({ redirect }) =>
    redirect(`${config.webUrl}/claim/cancelled`)
  )
  .get('/claim/:token', ({ params, redirect }) =>
    redirect(`${config.webUrl}/claim/${params.token}`)
  )
  .get('/api/v1/claim/:token', async ({ params, status }) => {
    const account = await AccountService.findByClaimToken(params.token)

    if (!account) {
      return status(404, { error: 'Claim link not found' })
    }

    return {
      name: account.name,
      status: account.status,
      email: account.email,
      email_verified: account.emailVerifiedAt !== null,
      balance_usd: (await Ledger.balance(account.id)) / 100,
      packs: Object.values(PACKS).map(pack => ({
        id: pack.id,
        name: pack.name,
        credit_usd: pack.creditUsdCents / 100,
        amount_cents: pack.amountCents,
        currency: pack.currency
      }))
    }
  })
  .post(
    '/api/v1/claim/:token/verify-email',
    async ({ params, body, status }) => {
      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, { error: 'Claim link not found' })
      }

      if (!account.emailVerifiedAt) {
        const result = await VerificationService.verify({
          accountId: account.id,
          purpose: 'email_verify',
          code: body.code
        })

        if (!result.ok) {
          return status(400, { error: INVALID_CODE_ERROR })
        }

        await AccountService.markEmailVerified(account.id)
      }

      return { verified: true }
    },
    { body: t.Object({ code: t.String({ minLength: 1, maxLength: 6 }) }) }
  )
  .post(
    '/api/v1/claim/:token/checkout',
    async ({ params, body, status }) => {
      // This is the path the claim page actually sells through, so leaving it
      // ungated let the kill switch stop agents while humans kept buying.
      if (config.killSwitch) {
        return status(503, {
          error:
            'Top-ups are temporarily paused by the operator. Try again later.'
        })
      }

      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, { error: 'Claim link not found' })
      }

      if (!account.email || !account.emailVerifiedAt) {
        return status(403, {
          error: 'Confirm your email before buying credits.'
        })
      }

      const pack = PACKS[body.pack]

      if (!pack) {
        return status(400, { error: 'Unknown pack' })
      }

      const checkoutUrl = await Billing.createTopupSession(account, pack)

      if (!checkoutUrl) {
        return status(503, { error: 'Billing not configured' })
      }

      return { checkout_url: checkoutUrl }
    },
    { body: t.Object({ pack: t.String() }) }
  )
  .post('/api/v1/claim/:token/billing-portal', async ({ params, status }) => {
    const account = await AccountService.findByClaimToken(params.token)

    if (!account) {
      return status(404, { error: 'Claim link not found' })
    }

    if (!account.stripeCustomerId) {
      return { portal_url: null }
    }

    const portalUrl = await Billing.createBillingPortalSession(
      account.stripeCustomerId,
      `${config.webUrl}/claim/${params.token}`
    )

    if (!portalUrl) {
      return status(503, { error: 'Billing not configured' })
    }

    return { portal_url: portalUrl }
  })

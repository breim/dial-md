import { Elysia, t } from 'elysia'

import { auth } from '@/plugins/auth'
import { config } from '@/config'
import { Billing } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'
import { PACKS } from '@/modules/credits/packs'

const packSummary = (packId: string) => {
  const pack = PACKS[packId]

  return {
    id: pack.id,
    credit_usd: pack.creditUsdCents / 100,
    amount_cents: pack.amountCents,
    currency: pack.currency
  }
}

export const creditRoutes = new Elysia({ prefix: '/api/v1' })
  .use(auth)
  .get(
    '/me/credits',
    async ({ account }) => ({
      balance_usd: (await Ledger.balance(account.id)) / 100,
      status: account.status,
      email: account.email,
      email_verified: account.emailVerifiedAt !== null,
      packs: Object.keys(PACKS).map(packSummary)
    }),
    { requireAgent: true }
  )
  .post(
    '/topups',
    async ({ account, body, status }) => {
      if (config.killSwitch) {
        return status(503, {
          error:
            'Top-ups are temporarily paused by the operator. Try again later.'
        })
      }

      if (!account.email) {
        return status(403, {
          error: 'Email required before payments.',
          action:
            "POST /api/v1/me/email with your human's email, then verify the " +
            'emailed code via POST /api/v1/me/email/verify.'
        })
      }

      if (!account.emailVerifiedAt) {
        return status(403, {
          error: 'Email not verified.',
          action:
            `Ask your human for the code emailed to ${account.email} and ` +
            'POST /api/v1/me/email/verify with it, or have them enter it on the claim page.'
        })
      }

      const pack = PACKS[body.pack]

      if (!pack) {
        return status(400, {
          error: `Unknown pack "${body.pack}". Available: ${Object.keys(PACKS).join(', ')}`
        })
      }

      const checkoutUrl = await Billing.createTopupSession(account, pack)

      if (!checkoutUrl) {
        return status(503, {
          error: 'Billing not configured (missing STRIPE_SECRET_KEY)'
        })
      }

      return status(201, {
        checkout_url: checkoutUrl,
        pack: packSummary(pack.id),
        instructions:
          'Send checkout_url to your human. After they pay, credits appear in ' +
          'GET /api/v1/me/credits (poll it). The link expires in 24h.'
      })
    },
    { requireAgent: true, body: t.Object({ pack: t.String() }) }
  )
  .get(
    '/me/invoices',
    async ({ account, status }) => {
      if (!account.stripeCustomerId) {
        return { invoices: [] }
      }

      const invoices = await Billing.listInvoices(account.stripeCustomerId)

      if (invoices === null) {
        return status(503, {
          error: 'Billing not configured (missing STRIPE_SECRET_KEY)'
        })
      }

      return { invoices }
    },
    { requireAgent: true }
  )

import { Elysia, t } from 'elysia'

import { auth } from '@/plugins/auth'
import { Billing } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'
import { PACKS } from '@/modules/credits/packs'

const packSummary = (packId: string) => {
  const pack = PACKS[packId]

  return {
    id: pack.id,
    minutes: pack.minutes,
    amount_cents: pack.amountCents,
    currency: pack.currency
  }
}

export const creditRoutes = new Elysia({ prefix: '/api/v1' })
  .use(auth)
  .get(
    '/me/credits',
    async ({ account }) => ({
      balance_minutes: await Ledger.balance(account.id),
      status: account.status,
      packs: Object.keys(PACKS).map(packSummary)
    }),
    { requireAgent: true }
  )
  .post(
    '/topups',
    async ({ account, body, status }) => {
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

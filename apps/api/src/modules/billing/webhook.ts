import { Elysia, t } from 'elysia'
import type Stripe from 'stripe'

import { config } from '@/config'
import { AccountService } from '@/modules/accounts/service'
import { stripe } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'

const CREDIT_EVENTS: Stripe.Event.Type[] = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded'
]

async function creditSession(session: Stripe.Checkout.Session) {
  const accountId = session.client_reference_id
  // Sessions created before the USD migration carry minutes metadata; they
  // stay redeemable for 24h and convert at the legacy 25 cents/minute.
  const amountUsdCents = session.metadata?.credit_usd_cents
    ? Number(session.metadata.credit_usd_cents)
    : Number(session.metadata?.minutes ?? 0) * 25

  if (session.payment_status !== 'paid' || !accountId || amountUsdCents <= 0) {
    return
  }

  const credited = await Ledger.topupFromStripe(
    accountId,
    amountUsdCents,
    session.id
  )

  if (credited) {
    await AccountService.activate(accountId)
  }
}

export const webhookRoutes = new Elysia().post(
  '/webhooks/stripe',
  async ({ body, headers, status }) => {
    if (!stripe || !config.stripe.webhookSecret) {
      return status(503, { error: 'Billing not configured' })
    }

    const signature = headers['stripe-signature']

    if (!signature) {
      return status(400, { error: 'Missing stripe-signature header' })
    }

    let event: Stripe.Event

    try {
      event = await stripe.webhooks.constructEventAsync(
        body,
        signature,
        config.stripe.webhookSecret
      )
    } catch {
      return status(400, { error: 'Invalid signature' })
    }

    if (CREDIT_EVENTS.includes(event.type)) {
      await creditSession(event.data.object as Stripe.Checkout.Session)
    }

    return { received: true }
  },
  // Signature verification needs the exact raw bytes, hence the text parser.
  { parse: 'text', body: t.String() }
)

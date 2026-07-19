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

// A refund gives back money that was already converted into credit, and a
// dispute takes it back by force. Either way the credit has to follow, or a
// stolen card buys calls that are then charged back for free.
const REVERSAL_EVENTS: Stripe.Event.Type[] = [
  'charge.refunded',
  'charge.dispute.created'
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

/**
 * A partial refund claws back proportionally to what was actually returned; a
 * dispute always takes the whole grant, since the whole payment is reversed.
 * Never exceeds what was credited, so a refund on a session that granted
 * nothing (or was credited at the legacy rate) cannot over-reverse.
 */
export function reversedAmount(
  credited: number,
  charge: { amount: number; amount_refunded: number },
  disputed: boolean
) {
  if (disputed) {
    return credited
  }

  return Math.min(
    credited,
    Math.round((credited * charge.amount_refunded) / (charge.amount || 1))
  )
}

// The reversal events carry a charge, not a session, so the session that
// granted the credit has to be looked up by payment intent.
async function sessionForCharge(charge: Stripe.Charge) {
  const paymentIntent =
    typeof charge.payment_intent === 'string'
      ? charge.payment_intent
      : charge.payment_intent?.id

  if (!stripe || !paymentIntent) {
    return null
  }

  const sessions = await stripe.checkout.sessions.list({
    payment_intent: paymentIntent,
    limit: 1
  })

  return sessions.data[0] ?? null
}

async function reverseCredit(event: Stripe.Event) {
  const disputed = event.type === 'charge.dispute.created'
  const charge = disputed
    ? ((event.data.object as Stripe.Dispute).charge as Stripe.Charge | string)
    : (event.data.object as Stripe.Charge)
  const resolved =
    typeof charge === 'string' ? await stripe?.charges.retrieve(charge) : charge

  if (!resolved) {
    return
  }

  const session = await sessionForCharge(resolved)
  const accountId = session?.client_reference_id

  if (!session || !accountId) {
    return
  }

  const credited = await Ledger.topupAmountForSession(session.id)

  await Ledger.clawback(
    accountId,
    reversedAmount(credited, resolved, disputed),
    event.id
  )

  if (disputed) {
    await AccountService.suspend(accountId)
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

    if (REVERSAL_EVENTS.includes(event.type)) {
      await reverseCredit(event)
    }

    return { received: true }
  },
  // Signature verification needs the exact raw bytes, hence the text parser.
  { parse: 'text', body: t.String() }
)

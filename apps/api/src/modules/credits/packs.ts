export interface Pack {
  id: string
  name: string
  creditUsdCents: number
  amountCents: number
  currency: string
  /** Price created in the Stripe dashboard; without it, inline price_data is used. */
  stripePriceId?: string
}

export const PACKS: Record<string, Pack> = {
  starter: {
    id: 'starter',
    name: 'Starter - $3.75 credit',
    creditUsdCents: 375,
    amountCents: 2500,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_STARTER
  },
  standard: {
    id: 'standard',
    name: 'Standard - $15 credit',
    creditUsdCents: 1500,
    amountCents: 7900,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_STANDARD
  },
  pro: {
    id: 'pro',
    name: 'Pro - $75 credit',
    creditUsdCents: 7500,
    amountCents: 29900,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_PRO
  }
}

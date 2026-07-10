export interface Pack {
  id: string
  name: string
  minutes: number
  amountCents: number
  currency: string
  /** Price criado no dashboard da Stripe; sem ele, usa price_data inline. */
  stripePriceId?: string
}

export const PACKS: Record<string, Pack> = {
  starter: {
    id: 'starter',
    name: 'Starter — 15 minutos',
    minutes: 15,
    amountCents: 2500,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_STARTER
  },
  standard: {
    id: 'standard',
    name: 'Standard — 60 minutos',
    minutes: 60,
    amountCents: 7900,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_STANDARD
  },
  pro: {
    id: 'pro',
    name: 'Pro — 300 minutos',
    minutes: 300,
    amountCents: 29900,
    currency: 'brl',
    stripePriceId: process.env.STRIPE_PRICE_PRO
  }
}

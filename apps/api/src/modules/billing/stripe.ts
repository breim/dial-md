import Stripe from 'stripe'

import { config } from '@/config'
import type { Account } from '@/modules/accounts/service'
import type { Pack } from '@/modules/credits/packs'

export const stripe = config.stripe.secretKey
  ? new Stripe(config.stripe.secretKey)
  : null

export abstract class Billing {
  /**
   * Creates a hosted Checkout Session and returns its URL: the link the
   * agent hands to its human. payment_method_types is intentionally omitted
   * so Stripe picks the payment methods to offer per buyer.
   */
  static async createTopupSession(
    account: Account,
    pack: Pack
  ): Promise<string | null> {
    if (!stripe) {
      return null
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: account.id,
      customer_email: account.email ?? undefined,
      line_items: [
        pack.stripePriceId
          ? { price: pack.stripePriceId, quantity: 1 }
          : {
              quantity: 1,
              price_data: {
                currency: pack.currency,
                unit_amount: pack.amountCents,
                product_data: { name: `CallMe Maybe - ${pack.name}` }
              }
            }
      ],
      metadata: {
        account_id: account.id,
        pack_id: pack.id,
        credit_usd_cents: String(pack.creditUsdCents)
      },
      success_url: `${config.baseUrl}/claim/success`,
      cancel_url: `${config.baseUrl}/claim/cancelled`
    })

    return session.url
  }
}

import Stripe from 'stripe'

import { config } from '@/config'
import type { Account } from '@/modules/accounts/service'
import { AccountService } from '@/modules/accounts/service'
import type { Pack } from '@/modules/credits/packs'

export const stripe = config.stripe.secretKey
  ? new Stripe(config.stripe.secretKey)
  : null

export interface InvoiceSummary {
  number: string | null
  created: number
  amountPaid: number
  currency: string
  status: Stripe.Invoice.Status | null
  hostedInvoiceUrl: string | null
  invoicePdf: string | null
}

export abstract class Billing {
  /**
   * Returns the account's Stripe customer id, creating and persisting one on
   * first use. Invoices attach to this customer so the human sees a single
   * billing history in the portal.
   */
  static async ensureCustomer(account: Account): Promise<string | null> {
    if (!stripe) {
      return null
    }

    if (account.stripeCustomerId) {
      return account.stripeCustomerId
    }

    const customer = await stripe.customers.create({
      email: account.email ?? undefined,
      name: account.name,
      metadata: { account_id: account.id }
    })

    await AccountService.setStripeCustomerId(account.id, customer.id)

    return customer.id
  }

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

    const customerId = await Billing.ensureCustomer(account)

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: account.id,
      customer: customerId ?? undefined,
      customer_email: customerId ? undefined : (account.email ?? undefined),
      invoice_creation: { enabled: true },
      line_items: [
        pack.stripePriceId
          ? { price: pack.stripePriceId, quantity: 1 }
          : {
              quantity: 1,
              price_data: {
                currency: pack.currency,
                unit_amount: pack.amountCents,
                product_data: { name: `Dial.md - ${pack.name}` }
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

  static async createBillingPortalSession(
    customerId: string,
    returnUrl: string
  ): Promise<string | null> {
    if (!stripe) {
      return null
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl
    })

    return session.url
  }

  static async listInvoices(
    customerId: string
  ): Promise<InvoiceSummary[] | null> {
    if (!stripe) {
      return null
    }

    const invoices = await stripe.invoices.list({
      customer: customerId,
      limit: 100
    })

    return invoices.data.map(invoice => ({
      number: invoice.number,
      created: invoice.created,
      amountPaid: invoice.amount_paid,
      currency: invoice.currency,
      status: invoice.status,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      invoicePdf: invoice.invoice_pdf ?? null
    }))
  }
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import AccountShell from '@/components/account/account-shell'
import AgreementNotice from '@/components/account/agreement-notice'
import BillingPortalButton from '@/components/account/billing-portal-button'
import PackList from '@/components/account/pack-list'
import VerifyEmailForm from '@/components/account/verify-email-form'
import { Badge } from '@/components/ui/badge'
import { claimEndpoint, type ClaimSummary } from '@/lib/claim'

export const metadata: Metadata = {
  title: 'Activate your account · Dial.md',
  robots: { index: false }
}

function NoEmailNotice() {
  return (
    <p className="leading-relaxed text-slate-600">
      This account has no email on file yet. Ask your agent to add one with POST
      /api/v1/me/email, then come back here to confirm the emailed code.
    </p>
  )
}

export default async function ClaimPage({
  params
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const res = await fetch(claimEndpoint(token), { cache: 'no-store' })

  if (res.status === 404) {
    notFound()
  }

  if (!res.ok) {
    throw new Error('Failed to load the account')
  }

  const summary: ClaimSummary = await res.json()

  return (
    <AccountShell>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance">
          📞 Dial.md
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-slate-600">
          Agent account <strong className="text-ink">{summary.name}</strong>
          {summary.status === 'active' ? (
            <Badge>active</Badge>
          ) : (
            <Badge variant="secondary">awaiting first payment</Badge>
          )}
        </p>
        <p className="mt-2 text-slate-600">
          Current balance:{' '}
          <strong className="text-ink">
            ${summary.balance_usd.toFixed(2)}
          </strong>
        </p>
      </div>

      <BillingPortalButton token={token} />

      <section className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight">
          {summary.email && !summary.email_verified
            ? 'Confirm your email'
            : 'Add credits'}
        </h2>
        {summary.email_verified ? (
          <>
            <PackList token={token} packs={summary.packs} />
            <p className="text-muted-foreground text-sm leading-relaxed">
              Payments are processed by Stripe. Credits appear on the account
              seconds after confirmation.
            </p>
            <AgreementNotice action="purchasing credits" />
          </>
        ) : summary.email ? (
          <VerifyEmailForm token={token} email={summary.email} />
        ) : (
          <NoEmailNotice />
        )}
      </section>
    </AccountShell>
  )
}

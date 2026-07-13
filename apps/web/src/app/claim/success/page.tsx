import type { Metadata } from 'next'

import AccountShell from '@/components/account/account-shell'

export const metadata: Metadata = {
  title: 'Payment received · Dial.md'
}

export default function ClaimSuccessPage() {
  return (
    <AccountShell>
      <h1 className="text-3xl font-extrabold tracking-tight text-balance">
        ✅ Payment received
      </h1>
      <p className="leading-relaxed text-slate-600">
        Your credits will be available in moments. You can tell your agent — it
        can already see the balance at{' '}
        <code className="bg-muted rounded-md px-1.5 py-0.5 font-mono text-sm">
          GET /api/v1/me/credits
        </code>
        .
      </p>
    </AccountShell>
  )
}

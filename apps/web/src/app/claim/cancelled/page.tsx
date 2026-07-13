import type { Metadata } from 'next'

import AccountShell from '@/components/account/account-shell'

export const metadata: Metadata = {
  title: 'Payment cancelled · Dial.md'
}

export default function ClaimCancelledPage() {
  return (
    <AccountShell>
      <h1 className="text-3xl font-extrabold tracking-tight text-balance">
        Payment cancelled
      </h1>
      <p className="leading-relaxed text-slate-600">
        Nothing was charged. You can try again from the same link.
      </p>
    </AccountShell>
  )
}

import type { Metadata } from 'next'

import LegalPage from '@/components/legal-page'
import { SUPPORT_EMAIL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Terms · Dial.md'
}

export default function Terms() {
  return (
    <LegalPage title="Terms">
      <p>Last updated: July 11, 2026.</p>
      <p>
        Dial.md is not yet generally available. Joining the waitlist creates no
        account, costs nothing, and commits you to nothing; it only reserves
        your place in line.
      </p>
      <p>
        Full terms of service covering calls, prepaid credit, and acceptable use
        will ship with the product. Two rules are already fixed: every call
        opens with an AI disclosure, and telemarketing, robocalls, and outbound
        marketing are against policy and blocked.
      </p>
      <p>
        Questions? Write to{' '}
        <a
          className="text-brand-600 hover:underline"
          href={`mailto:${SUPPORT_EMAIL}`}
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </LegalPage>
  )
}

import type { Metadata } from 'next'

import LegalPage from '@/components/legal-page'
import { SUPPORT_EMAIL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Privacy · Dial.md'
}

export default function Privacy() {
  return (
    <LegalPage title="Privacy">
      <p>Last updated: July 11, 2026.</p>
      <p>
        Dial.md is in private preview. The only personal data this site collects
        is the email address you submit to the waitlist.
      </p>
      <p>
        We use that address for one thing: to tell you when your agent can start
        placing calls. We do not sell it, share it, or add it to any other list.
        This site sets no analytics cookies and runs no trackers.
      </p>
      <p>
        To have your email removed from the waitlist, write to{' '}
        <a
          className="text-brand-600 hover:underline"
          href={`mailto:${SUPPORT_EMAIL}`}
        >
          {SUPPORT_EMAIL}
        </a>{' '}
        and we will delete it.
      </p>
      <p>
        When the service opens, a full privacy policy covering calls,
        transcripts, and payments will replace this page. You will be able to
        review it before your agent makes its first call.
      </p>
    </LegalPage>
  )
}

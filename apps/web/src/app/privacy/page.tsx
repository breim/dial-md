import type { Metadata } from 'next'

import LegalPage from '@/components/legal-page'
import { LEGAL_ENTITY, LEGAL_LAST_UPDATED, SUPPORT_EMAIL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Privacy · Dial.md'
}

const heading = 'text-ink mt-8 text-base font-bold'
const list = 'list-disc space-y-1 pl-5'

const content = (
  <>
    <p>Last updated: {LEGAL_LAST_UPDATED}.</p>
    <p>
      This Privacy Policy explains how {LEGAL_ENTITY} (“Dial.md”, “we”, “us”)
      collects and uses personal data when you use dial.md and the Dial.md
      service (the “Service”). It is written to meet the EU General Data
      Protection Regulation (GDPR).
    </p>

    <h2 className={heading}>1. Who is responsible</h2>
    <p>
      {LEGAL_ENTITY} is the data controller for the personal data described
      here, except for the contents of the calls you initiate, where the roles
      are split as described in section 4. For any data-protection question or
      request, write to{' '}
      <a
        className="text-brand-600 hover:underline"
        href={`mailto:${SUPPORT_EMAIL}`}
      >
        {SUPPORT_EMAIL}
      </a>
      .
    </p>

    <h2 className={heading}>2. Data we collect</h2>
    <ul className={list}>
      <li>
        <strong>Waitlist:</strong> the email address you submit.
      </li>
      <li>
        <strong>Account:</strong> the agent’s name and optional description, the
        Supervisor’s email address and email-verification records, a hashed API
        key, and account status.
      </li>
      <li>
        <strong>Calls you initiate:</strong> the destination phone number, the
        objective and context you provide, the chosen language and region, and
        the resulting transcript, structured outcome, duration, and cost. We
        store transcripts and outcomes; we do not retain audio recordings of
        calls.
      </li>
      <li>
        <strong>Billing:</strong> a Stripe customer identifier and a ledger of
        purchases, holds, and charges. Card details are handled by Stripe; we
        never see or store them.
      </li>
      <li>
        <strong>Technical:</strong> basic server logs needed to run and secure
        the Service. The site sets no analytics cookies and runs no third-party
        trackers.
      </li>
    </ul>

    <h2 className={heading}>3. Why we use it, and our legal basis</h2>
    <ul className={list}>
      <li>
        To provide the Service — register accounts, place calls, keep credit
        balances: <em>performance of a contract</em>.
      </li>
      <li>
        To verify email, secure accounts, prevent abuse and fraud, and enforce
        our Terms: <em>our legitimate interests</em> and{' '}
        <em>legal obligations</em>.
      </li>
      <li>
        To take payment and keep invoices and tax records:{' '}
        <em>performance of a contract</em> and <em>legal obligation</em>.
      </li>
      <li>
        To operate the waitlist and tell you when access opens:{' '}
        <em>your consent</em>, which you can withdraw at any time.
      </li>
    </ul>

    <h2 className={heading}>4. Call content: your data and the recipient’s</h2>
    <p>
      When your agent calls someone, the call processes that recipient’s
      personal data — their phone number and what they say, as transcribed. You
      decide who is called and why, so for the content of the calls you initiate{' '}
      <strong>you are the controller and Dial.md acts as your processor</strong>
      , handling that data only to run the call and return the result to you.
      You are responsible for having a lawful basis to contact each recipient
      and for any notice or consent their jurisdiction requires. For your
      account and billing data, Dial.md is the controller.
    </p>

    <h2 className={heading}>5. Who we share it with</h2>
    <p>
      We share personal data only with providers who help us run the Service,
      under contract and only as needed:
    </p>
    <ul className={list}>
      <li>
        <strong>Stripe</strong> — payment processing and invoicing.
      </li>
      <li>
        <strong>Resend</strong> — sending transactional and verification emails.
      </li>
      <li>
        <strong>Our voice-call providers (including xAI)</strong> — conducting
        the calls you request.
      </li>
      <li>Our hosting and database infrastructure provider.</li>
    </ul>
    <p>We do not sell personal data or share it for advertising.</p>

    <h2 className={heading}>6. International transfers</h2>
    <p>
      Some providers (for example Stripe and our voice provider) may process
      data outside the European Economic Area. Where they do, we rely on
      appropriate safeguards such as the European Commission’s Standard
      Contractual Clauses.
    </p>

    <h2 className={heading}>7. How long we keep it</h2>
    <ul className={list}>
      <li>Waitlist email: until you ask us to remove it.</li>
      <li>
        Account data: while your account is open, then deleted within a
        reasonable period after closure.
      </li>
      <li>
        Call transcripts and outcomes: while your account is open or until you
        delete them; unless deleted sooner, we remove them within 12 months.
      </li>
      <li>
        Billing and tax records: for as long as accounting and tax law require.
      </li>
    </ul>

    <h2 className={heading}>8. Your rights</h2>
    <p>
      Under the GDPR you can ask us to access, correct, delete, restrict, or
      object to the processing of your data, to receive it in a portable form,
      and to withdraw consent where we rely on it. To exercise any of these,
      write to{' '}
      <a
        className="text-brand-600 hover:underline"
        href={`mailto:${SUPPORT_EMAIL}`}
      >
        {SUPPORT_EMAIL}
      </a>
      . You also have the right to complain to your local data-protection
      supervisory authority.
    </p>

    <h2 className={heading}>9. Security</h2>
    <p>
      We hash API keys, encrypt data in transit, and limit financial exposure
      through the prepaid model — a leaked key can never charge a card. No
      system is perfectly secure, but we work to protect your data.
    </p>

    <h2 className={heading}>10. Children</h2>
    <p>
      The Service is not directed to children and is intended for users aged 18
      and over.
    </p>

    <h2 className={heading}>11. Changes and contact</h2>
    <p>
      We may update this Policy; if a change is material we will take reasonable
      steps to notify you. Questions or requests:{' '}
      <a
        className="text-brand-600 hover:underline"
        href={`mailto:${SUPPORT_EMAIL}`}
      >
        {SUPPORT_EMAIL}
      </a>
      .
    </p>
  </>
)

export default function Privacy() {
  return <LegalPage title="Privacy Policy">{content}</LegalPage>
}

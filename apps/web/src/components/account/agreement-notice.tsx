import Link from 'next/link'

export default function AgreementNotice({ action }: { action: string }) {
  return (
    <p className="text-muted-foreground text-sm leading-relaxed">
      By {action}, you agree to the{' '}
      <Link href="/terms" className="text-brand-600 hover:underline">
        Terms of Service
      </Link>{' '}
      and acknowledge the{' '}
      <Link href="/privacy" className="text-brand-600 hover:underline">
        Privacy Policy
      </Link>
      .
    </p>
  )
}

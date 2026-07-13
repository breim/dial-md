import Link from 'next/link'
import type { ReactNode } from 'react'

export default function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div className="landing-page app-content font-jakarta text-ink min-h-screen bg-white">
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <Link
          href="/"
          className="text-brand-600 text-sm font-semibold transition hover:underline"
        >
          ← Back to Dial.md
        </Link>
        <div className="mt-6 space-y-6">{children}</div>
      </main>
    </div>
  )
}

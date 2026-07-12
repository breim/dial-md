import Link from 'next/link'
import type { ReactNode } from 'react'

export default function LegalPage({
  title,
  children
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="landing-page font-jakarta text-ink min-h-screen bg-white">
      <main className="mx-auto max-w-2xl px-6 py-16">
        <Link
          href="/"
          className="text-brand-600 text-sm font-semibold transition hover:underline"
        >
          ← Back to Dial.md
        </Link>
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-balance">
          {title}
        </h1>
        <div className="mt-6 space-y-4 leading-relaxed text-slate-600">
          {children}
        </div>
      </main>
    </div>
  )
}

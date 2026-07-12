import type { ReactNode } from 'react'

const TONES = {
  white: 'bg-white ring-slate-200',
  grad: 'card-grad ring-brand-200 relative overflow-hidden'
} as const

export default function Tile({
  className,
  children,
  title,
  caption,
  tone = 'white'
}: {
  className: string
  children: ReactNode
  title: string
  caption: string
  tone?: keyof typeof TONES
}) {
  return (
    <div
      className={`${className} ${TONES[tone]} flex min-w-0 flex-col rounded-2xl p-5 ring-1 transition motion-safe:hover:-translate-y-0.5 sm:p-6`}
    >
      {tone === 'grad' && (
        <div className="bg-brand-200/50 absolute -top-10 -right-8 h-28 w-28 rounded-full blur-2xl" />
      )}
      <div className="relative min-w-0 flex-1">{children}</div>
      <div className="relative mt-5">
        <h3 className="text-ink text-base font-bold">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          {caption}
        </p>
      </div>
    </div>
  )
}

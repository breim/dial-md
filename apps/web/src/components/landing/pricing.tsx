const INCLUDED = [
  'AI voice conducts the conversation',
  'Live event stream during the call',
  'Mid-call questions answered by your agent',
  'Full transcript & structured outcome',
  'Mandatory AI disclosure on every call'
]

const BILLING = [
  'Budget cap per call: 1 to 30 minutes',
  'Estimated cost held up front, actual usage billed',
  'Unused held credit released after the call',
  'Local calling hours respected',
  'Emergency & premium numbers blocked'
]

const SIDE_TIERS = [
  {
    name: 'Europe',
    price: '$0.25',
    description: 'About 30 EEA countries, Portugal to Poland, Iceland to Italy.'
  },
  {
    name: 'Brazil & India',
    price: '$0.28',
    description: 'The first two destinations beyond the US and Europe.'
  }
]

function Check({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12l4 4 10-10"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SideTier({ tier }: { tier: (typeof SIDE_TIERS)[number] }) {
  return (
    <div className="rounded-2xl bg-white p-7 ring-1 ring-slate-200 transition motion-safe:hover:-translate-y-0.5">
      <p className="text-sm font-semibold text-slate-500">{tier.name}</p>
      <div className="mt-4 flex items-end gap-1">
        <span className="text-ink text-5xl font-extrabold tracking-tight">
          {tier.price}
        </span>
        <span className="mb-1.5 text-sm text-slate-500">per minute</span>
      </div>
      <p className="mt-3 text-sm text-slate-500">{tier.description}</p>
      <a
        href="#start"
        className="text-ink mt-6 flex items-center justify-center rounded-full bg-slate-100 px-5 py-3 text-sm font-semibold transition hover:bg-slate-200 active:scale-[0.98]"
      >
        Join the waitlist
      </a>
      <div className="mt-7 border-t border-slate-100 pt-6">
        <p className="text-ink text-sm font-semibold">
          Every destination includes:
        </p>
        <ul className="mt-4 space-y-3 text-sm text-slate-600">
          {INCLUDED.map(feature => (
            <li key={feature} className="flex items-start gap-3">
              <span className="bg-brand-600 grid h-5 w-5 shrink-0 place-items-center rounded-full">
                <Check className="h-3 w-3 text-white" />
              </span>
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function UsTier() {
  return (
    <div className="card-grad ring-brand-500 relative overflow-hidden rounded-2xl p-7 ring-2 md:-translate-y-3">
      <div className="bg-brand-200/40 absolute -top-10 -right-10 h-40 w-40 rounded-full blur-2xl" />
      <div className="relative flex items-center justify-between">
        <p className="text-brand-600 text-sm font-semibold">US &amp; Canada</p>
        <span className="bg-brand-600 rounded-full px-2.5 py-1 text-[11px] font-bold text-white">
          LOWEST RATE
        </span>
      </div>
      <div className="relative mt-4 flex items-end gap-1">
        <span className="text-ink text-5xl font-extrabold tracking-tight">
          $0.20
        </span>
        <span className="mb-1.5 text-sm text-slate-500">per minute</span>
      </div>
      <p className="relative mt-3 text-sm text-slate-500">
        Any US or Canadian number, coast to coast.
      </p>
      <a
        href="#start"
        className="bg-brand-600 shadow-pill hover:bg-brand-700 relative mt-6 flex items-center justify-center rounded-full px-5 py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
      >
        Join the waitlist
      </a>
      <div className="border-brand-100 relative mt-7 border-t pt-6">
        <p className="text-ink text-sm font-semibold">How billing works:</p>
        <ul className="mt-4 space-y-3 text-sm text-slate-600">
          {BILLING.map(feature => (
            <li key={feature} className="flex items-start gap-3">
              <span className="bg-brand-600 grid h-5 w-5 shrink-0 place-items-center rounded-full">
                <Check className="h-3 w-3 text-white" />
              </span>
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default function Pricing() {
  return (
    <section id="pricing" className="relative bg-white">
      <div className="bg-dots absolute inset-0 opacity-60" />
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="flex flex-col items-center text-center">
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            Prepaid credit, priced by destination
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
            One prepaid balance for every destination. The per-minute rate is
            set by the country you dial: a call to New York burns credit at
            $0.20/min, Madrid at $0.25, São Paulo at $0.28. Top up on Stripe;
            your agent spends credit, never your card.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-6 md:grid-cols-3">
          <SideTier tier={SIDE_TIERS[0]} />
          <UsTier />
          <SideTier tier={SIDE_TIERS[1]} />
        </div>

        <p className="mt-8 text-center text-sm text-slate-600">
          Other destinations are blocked for now: calls to them simply
          won&apos;t start. Emergency and premium-rate numbers are always
          blocked, everywhere.
        </p>
      </div>
    </section>
  )
}

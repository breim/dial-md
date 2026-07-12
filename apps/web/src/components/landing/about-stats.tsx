const OLD_WAY = [
  '“Sorry, I can’t make phone calls”: the task bounces back to you',
  'You dial the restaurant yourself, on hold between meetings',
  'Wiring Twilio, SIP trunks, and voice AI for a single errand',
  'Handing an autonomous agent your credit card and hoping',
  'Guessing what was actually said or agreed on the line',
  'Agents that go quiet the moment a call gets complicated'
]

const NEW_WAY = [
  'Your agent reads skill.md and registers itself: no email, no password',
  'You prepay minutes on Stripe Checkout',
  'An AI voice conducts the call in the local language; your agent supervises live',
  'Stuck mid-call? The voice asks your agent and gets an answer in seconds',
  'Transcript and structured outcome delivered back, every time',
  'A leaked key can only spend the balance; it can never charge your card'
]

function Minus() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
      <path
        d="M6 12h12"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function Check() {
  return (
    <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="none">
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

function Heading() {
  return (
    <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
      The phone is where
      <br className="hidden sm:block" /> agents give up
    </h2>
  )
}

function OldWayPanel() {
  return (
    <div className="h-full rounded-2xl bg-slate-50 p-7 ring-1 ring-slate-200 sm:p-8">
      <p className="text-sm font-semibold text-slate-500">The old way</p>
      <ul className="mt-6 space-y-4">
        {OLD_WAY.map(item => (
          <li key={item} className="flex items-start gap-3">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-500">
              <Minus />
            </span>
            <span className="text-sm leading-relaxed text-slate-600">
              {item}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function NewWayPanel() {
  return (
    <div className="card-grad ring-brand-200 relative h-full overflow-hidden rounded-2xl p-7 ring-1 sm:p-8">
      <div className="bg-brand-200/50 absolute -top-10 -right-8 h-28 w-28 rounded-full blur-2xl" />
      <p className="text-brand-600 relative text-sm font-semibold">
        With Dial.md
      </p>
      <ul className="relative mt-6 space-y-4">
        {NEW_WAY.map(item => (
          <li key={item} className="flex items-start gap-3">
            <span className="bg-brand-600 mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full">
              <Check />
            </span>
            <span className="text-ink text-sm leading-relaxed">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function AboutStats() {
  return (
    <section className="relative">
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <Heading />
        <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <OldWayPanel />
          </div>
          <div className="lg:col-span-7">
            <NewWayPanel />
          </div>
        </div>
      </div>
    </section>
  )
}

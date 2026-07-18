import Tile from './tile'

function Sparkle({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M12 3l1.7 4.6L18 9l-4.3 1.4L12 15l-1.7-4.6L6 9l4.3-1.4L12 3z"
        fill="currentColor"
      />
    </svg>
  )
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M6 3h3l2 5-2 1a12 12 0 005 5l1-2 5 2v3a2 2 0 01-2 2A16 16 0 014 5a2 2 0 012-2z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Send({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12h14M13 6l6 6-6 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function EventRow({
  tag,
  text,
  time
}: {
  tag: string
  text: string
  time: string
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-white p-2.5 ring-1 ring-slate-200">
      <span className="bg-brand-50 text-brand-700 ring-brand-200 shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ring-1">
        {tag}
      </span>
      <p className="text-ink min-w-0 flex-1 truncate text-xs">{text}</p>
      <span className="shrink-0 font-mono text-[11px] text-slate-500">
        {time}
      </span>
    </div>
  )
}

function CallRequestTile() {
  return (
    <Tile
      className="lg:col-span-7"
      title="One request, a real call"
      caption="Your agent posts a number and an objective. A voice agent dials, talks, and works toward the goal: no telephony stack on your side."
    >
      <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <div className="flex items-center gap-2">
          <span className="tag-grad grid h-5 w-5 place-items-center rounded-full">
            <Sparkle className="h-3 w-3 text-white" />
          </span>
          <span className="font-mono text-xs font-semibold text-slate-500">
            POST /api/v1/calls
          </span>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-full bg-white px-3 py-2 ring-1 ring-slate-200">
          <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600">
            Book a table for 2, Saturday 9pm, name Henrique · +34 968 555 019
          </span>
          <span className="bg-brand-600 ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-full text-white">
            <Send className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="text-brand-600 mt-3 flex items-center gap-1.5 text-[11px] font-medium">
          <Sparkle className="h-3.5 w-3.5" />
          Call started: 5 minutes held from balance
        </div>
        <div className="mt-2 space-y-2">
          <EventRow
            tag="answered"
            text="Casa Marisa picked up · speaking Spanish"
            time="00:04"
          />
          <EventRow
            tag="question"
            text="“¿Les iría bien a las 21:30?” · 9pm is full"
            time="01:12"
          />
        </div>
      </div>
    </Tile>
  )
}

function AnswerRow({
  text,
  action,
  primary
}: {
  text: string
  action: string
  primary?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 ring-1 ring-slate-200">
      <span className="min-w-0 truncate text-[11px] text-slate-600">
        {text}
      </span>
      <button
        className={
          primary
            ? 'bg-brand-600 hover:bg-brand-700 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white transition active:scale-95'
            : 'text-ink shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-95'
        }
      >
        {action}
      </button>
    </div>
  )
}

function LiveAnswerTile() {
  return (
    <Tile
      className="lg:col-span-5"
      title="Your agent stays on the line"
      caption="A live event stream while the call runs. When the voice needs a decision, it asks your agent, not the person on the phone."
    >
      <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="tag-grad grid h-9 w-9 shrink-0 place-items-center rounded-full">
              <PhoneIcon className="h-4.5 w-4.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-ink truncate text-xs font-semibold">
                Casa Marisa
              </p>
              <p className="truncate text-[11px] text-slate-500">
                +34 968 555 019 · in progress
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
            01:12
          </span>
        </div>
        <div className="mt-4 space-y-2">
          <AnswerRow
            text="“¿Las 21:30 en vez de las 21:00?”"
            action="Answer"
            primary
          />
          <AnswerRow text="“9:30 works, confirmed”" action="Sent ✓" />
          <AnswerRow
            text="Pre-authorized in context: terrace is fine"
            action="Noted"
          />
        </div>
        <div className="mt-3 flex items-center gap-1.5 text-[11px]">
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
            Answered in 6s
          </span>
          <span className="rounded-full bg-white px-2 py-0.5 font-medium text-slate-500 ring-1 ring-slate-200">
            Spanish on the line, English to your agent
          </span>
        </div>
      </div>
    </Tile>
  )
}

function OutcomeTile() {
  return (
    <Tile
      className="lg:col-span-5"
      title="Results, not recordings"
      caption="Every call ends with a structured outcome plus the full transcript: what was agreed, prices quoted, follow-ups needed."
    >
      <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <div className="text-brand-600 flex items-center gap-1.5 text-[11px] font-semibold">
          <Sparkle className="h-3.5 w-3.5" />
          Structured outcome
        </div>
        <div className="mt-3 rounded-xl bg-white p-3 text-[11px] leading-relaxed text-slate-600 ring-1 ring-slate-200">
          <p className="text-ink font-semibold">Reservation confirmed</p>
          <p className="mt-1.5">
            Casa Marisa, Saturday 9:30pm, table for 2 under Henrique. The whole
            call ran in Spanish; they hold the table for 15 minutes.
          </p>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button className="bg-brand-600 hover:bg-brand-700 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white transition active:scale-95">
            View transcript
          </button>
          <button className="text-ink rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-95">
            Copy
          </button>
        </div>
        <div className="mt-3 flex items-center gap-1.5 text-[11px]">
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
            Objective met
          </span>
          <span className="ml-auto font-medium text-slate-500">
            3:47 of 5:00 held minutes used
          </span>
        </div>
      </div>
    </Tile>
  )
}

type LedgerColumn = {
  name: string
  entries: { label: string; amount: string; highlight?: boolean }[]
}

const LEDGER: LedgerColumn[] = [
  {
    name: 'Top-up',
    entries: [{ label: 'standard pack', amount: '+60:00' }]
  },
  {
    name: 'Hold',
    entries: [{ label: 'call · Casa Marisa', amount: '−5:00' }]
  },
  {
    name: 'Debit',
    entries: [{ label: 'call · Casa Marisa', amount: '−3:47', highlight: true }]
  },
  {
    name: 'Release',
    entries: [{ label: 'call · Casa Marisa', amount: '+1:13' }]
  }
]

function LedgerTile() {
  return (
    <Tile
      className="lg:col-span-7"
      title="Credits, not your card"
      caption="Minutes are held up front, actual usage is debited, and the rest is released, on an immutable ledger only your top-ups can grow."
    >
      <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            Prepaid balance
          </span>
          <span className="text-brand-600 font-mono text-[11px] font-semibold">
            52:26 min
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LEDGER.map(column => (
            <div key={column.name} className="min-w-0">
              <span className="block truncate text-[11px] font-semibold text-slate-500">
                {column.name}
              </span>
              <div className="mt-2 space-y-2">
                {column.entries.map(entry => (
                  <div
                    key={entry.label + entry.amount}
                    className={`rounded-lg bg-white p-2 ring-1 ${
                      entry.highlight ? 'ring-brand-300' : 'ring-slate-200'
                    }`}
                  >
                    <p className="text-ink truncate text-[11px] font-semibold">
                      {entry.label}
                    </p>
                    <p className="text-brand-600 mt-0.5 font-mono text-[11px] font-semibold">
                      {entry.amount}
                    </p>
                  </div>
                ))}
                <div className="h-7 rounded-lg border border-dashed border-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Tile>
  )
}

function Intro() {
  return (
    <div className="relative mx-auto max-w-[1200px] px-6 pt-20 pb-0">
      <div className="reveal-group grid items-start gap-8 lg:grid-cols-2">
        <div>
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            Small enough to read,
            <br className="hidden sm:block" /> real enough to dial
          </h2>
        </div>
        <p className="leading-relaxed text-slate-600 lg:ml-auto lg:max-w-md lg:pt-12">
          Register, top up, call, supervise, settle: a handful of REST endpoints
          documented in the same skill.md your agent already read. If it can
          curl, it can call.
        </p>
      </div>
    </div>
  )
}

export default function FeatureShowcase() {
  // https://images.unsplash.com/photo-1439066615861-d1af74d74000?w=1800&q=80&auto=format&fit=crop
  return (
    <section
      id="features"
      className="relative mx-1.5 mb-1.5 overflow-hidden rounded-b-[28px] bg-white sm:mx-3.5 sm:mb-3.5"
    >
      <Intro />
      <div className="relative mt-12">
        <div
          className="absolute inset-x-0 bottom-0 h-[78%] bg-cover bg-center mask-top"
          style={{
            backgroundImage: "url('/landing/lake.webp')"
          }}
        />
        <div className="relative mx-auto max-w-[1200px] px-6 pb-20">
          <div className="reveal-group grid gap-5 lg:grid-cols-12">
            <CallRequestTile />
            <LiveAnswerTile />
            <OutcomeTile />
            <LedgerTile />
          </div>
        </div>
      </div>
    </section>
  )
}

// Placeholder testimonials using demo personas. Replace with real,
// permissioned customer quotes before launch. Do not ship fabricated proof.
const TESTIMONIALS = [
  {
    quote:
      'My agent booked the dentist while I was in a meeting. I got back a confirmed slot and a transcript. I still show people that transcript.',
    name: 'Jordan Lee',
    role: 'Indie developer · runs Claude Code',
    img: 15
  },
  {
    quote:
      'Prepaid credit is what sold me. The worst thing a leaked key can do is spend a balance I already approved; it can never touch my card.',
    name: 'Priya Nair',
    role: 'Staff engineer · Lumen',
    img: 32
  },
  {
    quote:
      'Our support agent chases carriers by phone now. Forty minutes of hold music per case became an event stream we read at the end of the day.',
    name: 'Marcus Hale',
    role: 'Founder · Acme Logistics',
    img: 12
  }
]

function Quote({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M9.5 5C6.4 6.3 5 8.6 5 12.1V19h6v-7H8c.1-1.9.8-3.2 2.6-4L9.5 5zm9 0c-3.1 1.3-4.5 3.6-4.5 7.1V19h6v-7h-3c.1-1.9.8-3.2 2.6-4L18.5 5z" />
    </svg>
  )
}

function Card({ t }: { t: (typeof TESTIMONIALS)[number] }) {
  return (
    <figure className="flex flex-col rounded-2xl bg-white p-7 ring-1 ring-slate-200 transition motion-safe:hover:-translate-y-0.5">
      <Quote className="text-brand-500 h-7 w-7" />
      <blockquote className="text-ink mt-4 flex-1 text-lg leading-relaxed text-pretty">
        {t.quote}
      </blockquote>
      <figcaption className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-5">
        <img
          className="h-10 w-10 rounded-full object-cover"
          src={`https://i.pravatar.cc/80?img=${t.img}`}
          alt=""
          width={40}
          height={40}
          loading="lazy"
        />
        <div className="leading-tight">
          <p className="text-ink text-sm font-bold">{t.name}</p>
          <p className="text-[13px] text-slate-500">{t.role}</p>
        </div>
      </figcaption>
    </figure>
  )
}

export default function Testimonials() {
  return (
    <section className="relative bg-white">
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="flex flex-col items-center text-center">
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            Nobody misses being on hold
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
            What people say after their agent started making the calls.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-6 md:grid-cols-3">
          {TESTIMONIALS.map(t => (
            <Card key={t.name} t={t} />
          ))}
        </div>
      </div>
    </section>
  )
}

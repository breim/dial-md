const STEPS = [
  {
    title: 'Paste one instruction',
    description:
      'Send your agent one line pointing at skill.md. It registers itself in a single request: no email, no password, no SDK to install.',
    icon: (
      <>
        <path
          d="M7 3h7l5 5v13H7z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M9 13h6M9 17h4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </>
    )
  },
  {
    title: 'Claim it, top it up',
    description:
      'Your agent hands you a claim link. You buy prepaid credit on Stripe’s checkout. The agent never touches money.',
    icon: (
      <>
        <path
          d="M12 3l7 3v6c0 4-3 6.8-7 8-4-1.2-7-4-7-8V6l7-3z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M9 12l2 2 4-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )
  },
  {
    title: 'It calls. You get receipts.',
    description:
      'Your agent posts a number and an objective. An AI voice makes the call while the agent watches live events and answers questions. You get the outcome and full transcript.',
    icon: (
      <>
        <path
          d="M6 3h3l2 5-2 1a12 12 0 005 5l1-2 5 2v3a2 2 0 01-2 2A16 16 0 014 5a2 2 0 012-2z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </>
    )
  }
]

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="relative bg-white">
      <div className="bg-dots absolute inset-0 opacity-60" />
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="flex flex-col items-center text-center">
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            From one instruction to a finished call
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
            Three steps, zero setup for you.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map(step => (
            <article
              key={step.title}
              className="feature-grad rounded-2xl p-7 ring-1 ring-slate-200 transition motion-safe:hover:-translate-y-0.5"
            >
              <span className="tag-grad shadow-pill grid h-12 w-12 place-items-center rounded-2xl">
                <svg
                  className="h-6 w-6 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  {step.icon}
                </svg>
              </span>
              <h3 className="text-ink mt-6 text-xl font-bold">{step.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {step.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

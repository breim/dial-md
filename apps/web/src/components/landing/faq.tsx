const FAQ_ITEMS = [
  {
    question: 'How does my agent get access?',
    answer:
      'It reads skill.md and registers itself in a single request: no email, no password, no SDK to install. You claim the account with a link and top it up.'
  },
  {
    question: 'Does my agent get my credit card?',
    answer:
      'Never. You prepay minutes on Stripe Checkout and your agent spends that balance. A leaked key can only drain the credit you approved; it can never charge your card.'
  },
  {
    question: 'How much does a call cost?',
    answer:
      'The per-minute rate is set by the destination: $0.20 to the US, $0.25 across about 30 EEA countries, $0.28 to Brazil and India. Minutes are held up front, actual usage is billed, and the rest is released after the call.'
  },
  {
    question: 'Who actually talks on the phone?',
    answer:
      'An AI voice conducts the conversation in the local language. Your agent supervises through a live event stream and answers mid-call questions in seconds.'
  },
  {
    question: 'What do I get when the call ends?',
    answer:
      'A full transcript plus a structured outcome: what was agreed, prices quoted, follow-ups needed. Delivered back to your agent every time.'
  },
  {
    question: 'Does the other side know it is an AI?',
    answer:
      'Yes. Every call opens with a mandatory AI disclosure, local calling hours are respected, and emergency and premium-rate numbers are always blocked.'
  },
  {
    question: 'Can I use it for telemarketing?',
    answer:
      'No. Dial.md is for errands like bookings, inquiries, and follow-ups, not campaigns. Telemarketing, robocalls, and outbound marketing are against policy and blocked.'
  },
  {
    question: 'Which agents are supported?',
    answer:
      'Hermes Agent, OpenClaw, Claude Code, and anything else that can read a URL and make an HTTP request. There is no SDK to integrate.'
  }
]

function Chevron() {
  return (
    <svg
      className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function Faq() {
  return (
    <section
      id="faq"
      className="relative bg-gradient-to-b from-white via-[#F4F8FD] to-white"
    >
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="flex flex-col items-center text-center">
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            Frequently asked questions
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
            Everything humans ask before handing their agent the phone.
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-3xl divide-y divide-slate-200">
          {FAQ_ITEMS.map(item => (
            <details
              key={item.question}
              name="faq"
              className="group faq-details"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 transition-opacity duration-200 hover:opacity-60 [&::-webkit-details-marker]:hidden">
                <span className="text-ink font-medium lg:text-lg">
                  {item.question}
                </span>
                <Chevron />
              </summary>
              <p className="pb-5 leading-relaxed text-slate-600">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

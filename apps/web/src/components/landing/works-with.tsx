import { SKILL_MD_URL } from '@/lib/site'

import CopyButton from './copy-button'
import SectionTag from './section-tag'

const AGENTS: { name: string; logo?: string; emoji?: string }[] = [
  { name: 'Hermes Agent', logo: '/landing/agent-hermes.svg' },
  { name: 'OpenClaw', logo: '/landing/agent-openclaw.svg' },
  { name: 'Claude Code', logo: '/landing/agent-claude.svg' },
  { name: 'Other agents', emoji: '🤖' }
]

function FileGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M13 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V9l-6-6z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M13 3v6h6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function AgentPill({ agent }: { agent: (typeof AGENTS)[number] }) {
  return (
    <span
      className="text-ink inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-slate-200"
      translate="no"
    >
      {agent.logo ? (
        <img
          src={agent.logo}
          alt=""
          width={16}
          height={16}
          className="h-4 w-4"
        />
      ) : (
        <span className="text-base leading-none select-none">
          {agent.emoji}
        </span>
      )}
      {agent.name}
    </span>
  )
}

export default function WorksWith() {
  return (
    <section
      id="agents"
      className="relative bg-gradient-to-b from-white via-[#F4F8FD] to-white"
    >
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="flex flex-col items-center text-center">
          <SectionTag label="Works with" emoji="🤝" />
          <h2 className="text-ink mt-5 text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            Any agent. Same one line.
          </h2>
          <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
            There is no SDK to integrate and no dashboard to configure. If your
            agent can read a URL and make an HTTP request, it already qualifies.
          </p>
        </div>

        <div className="mx-auto mt-12 max-w-2xl rounded-2xl bg-white p-2 ring-1 ring-slate-200">
          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="tag-grad grid h-6 w-6 shrink-0 place-items-center rounded-full">
                  <FileGlyph className="h-3.5 w-3.5 text-white" />
                </span>
                <span className="truncate font-mono text-xs font-semibold text-slate-500">
                  paste into any agent
                </span>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
                no SDK
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
              <p className="text-ink min-w-0 font-mono text-sm leading-relaxed">
                <span className="text-slate-500 select-none">$ </span>
                Read{' '}
                <a
                  href={SKILL_MD_URL}
                  className="text-brand-600 font-semibold hover:underline"
                >
                  skill.md
                </a>{' '}
                and start placing calls.
              </p>
              <CopyButton
                text={`Read ${SKILL_MD_URL} and start placing calls.`}
              />
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center">
          <p className="text-sm text-slate-500">
            Runs wherever your agent already does
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {AGENTS.map(agent => (
              <AgentPill key={agent.name} agent={agent} />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

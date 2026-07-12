import { SKILL_MD_URL } from '@/lib/site'

import CopyButton from './copy-button'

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
    <div id="agents" className="flex w-full scroll-mt-24 flex-col items-center">
      <div className="shadow-glass w-full max-w-2xl rounded-2xl bg-white p-2 ring-1 ring-slate-200">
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
        <p className="hero-copy text-sm font-medium text-white/90">
          Runs wherever your agent already does
        </p>
        <div className="mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-3">
          {AGENTS.map(agent => (
            <AgentPill key={agent.name} agent={agent} />
          ))}
        </div>
      </div>
    </div>
  )
}

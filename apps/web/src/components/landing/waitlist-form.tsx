'use client'

import { useEffect, useRef, useState, type FormEvent, type Ref } from 'react'

import { API_BASE_URL } from '@/lib/site'

const TONES = {
  hero: 'shadow-glass bg-gradient-to-b from-white/35 to-white/15 ring-white/50 backdrop-blur-xl',
  light: 'shadow-glass bg-white/50 ring-slate-200/60 backdrop-blur-xl'
} as const

type Status = 'idle' | 'pending' | 'done' | 'error'

function CheckIcon() {
  return (
    <span className="bg-brand-600 grid h-5 w-5 shrink-0 place-items-center rounded-full">
      <svg
        className="h-3 w-3 text-white"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
      >
        <path
          d="M5 12l4 4 10-10"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

function Confirmation() {
  return (
    <div className="agent-fade shadow-pill flex items-center gap-2.5 rounded-2xl bg-white px-4 py-3">
      <CheckIcon />
      <p className="text-ink text-sm font-semibold" role="status">
        You&apos;re on the list. We&apos;ll email you when the lines open.
      </p>
    </div>
  )
}

function EmailRow({
  status,
  inputRef
}: {
  status: Status
  inputRef: Ref<HTMLInputElement>
}) {
  return (
    <>
      <div className="shadow-pill focus-within:ring-brand-600 flex flex-col gap-2 rounded-2xl bg-white p-1.5 focus-within:ring-2 sm:flex-row sm:items-center">
        <input
          ref={inputRef}
          type="email"
          name="email"
          required
          placeholder="you@example.com"
          aria-label="Email"
          autoComplete="email"
          inputMode="email"
          className="text-ink min-w-0 flex-1 bg-transparent px-4 py-3 text-sm placeholder:text-slate-500 focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={status === 'pending'}
          className="bg-ink w-full shrink-0 rounded-xl px-5 py-3 text-sm font-semibold whitespace-nowrap text-white transition hover:bg-black active:scale-[0.98] disabled:opacity-70 disabled:active:scale-100 sm:w-auto"
        >
          {status === 'pending' ? 'Joining…' : 'Join the waitlist'}
        </button>
      </div>
      {status === 'error' && (
        <p
          role="alert"
          className="agent-fade mt-2 rounded-xl bg-white/90 px-4 py-2 text-sm font-medium text-red-700"
        >
          We couldn&apos;t save your email. Check your connection and try again.
        </p>
      )}
    </>
  )
}

export default function WaitlistForm({ tone }: { tone: keyof typeof TONES }) {
  const [status, setStatus] = useState<Status>('idle')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (tone !== 'hero') {
      return
    }

    const focusInput = () => {
      if (window.location.hash === '#start') {
        inputRef.current?.focus({ preventScroll: true })
      }
    }

    window.addEventListener('hashchange', focusInput)

    return () => window.removeEventListener('hashchange', focusInput)
  }, [tone])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (status === 'pending') {
      return
    }

    const email = new FormData(e.currentTarget).get('email')

    setStatus('pending')

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/waitlist`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email })
      })

      setStatus(res.ok ? 'done' : 'error')
    } catch {
      setStatus('error')
    }
  }

  return (
    <form
      onSubmit={submit}
      className={`w-full max-w-md rounded-3xl p-2 ring-1 ${TONES[tone]}`}
    >
      {status === 'done' ? (
        <Confirmation />
      ) : (
        <EmailRow status={status} inputRef={inputRef} />
      )}
    </form>
  )
}

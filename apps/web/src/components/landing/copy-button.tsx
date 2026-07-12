'use client'

import { useState } from 'react'

export default function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access denied: the mono line stays selectable by hand.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="bg-ink shrink-0 rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition hover:bg-black active:scale-95"
    >
      {copied ? 'Copied ✓' : 'Copy'}
    </button>
  )
}

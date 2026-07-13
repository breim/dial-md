'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'

export default function CopyBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access denied: the text stays selectable by hand.
    }
  }

  return (
    <div className="relative">
      <pre className="bg-muted overflow-x-auto rounded-lg px-4 py-3 pr-24 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
        {text}
      </pre>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={copy}
        className="absolute top-2 right-2"
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}

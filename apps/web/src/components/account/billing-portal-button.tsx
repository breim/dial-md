'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { claimEndpoint } from '@/lib/claim'

export default function BillingPortalButton({ token }: { token: string }) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const open = async () => {
    if (pending) {
      return
    }

    setPending(true)
    setMessage(null)

    try {
      const res = await fetch(claimEndpoint(token, '/billing-portal'), {
        method: 'POST'
      })
      const data = await res.json().catch(() => null)

      if (!res.ok) {
        setMessage(
          data?.error ?? 'Something went wrong. Please try again in a moment.'
        )

        return
      }

      if (!data?.portal_url) {
        setMessage(
          'No invoices yet. They appear here after your first purchase.'
        )

        return
      }

      window.location.assign(data.portal_url)
    } catch {
      setMessage('Something went wrong. Please try again in a moment.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" onClick={open} disabled={pending}>
        {pending ? 'Opening…' : 'View invoices'}
      </Button>
      {message && <p className="text-muted-foreground text-sm">{message}</p>}
    </div>
  )
}

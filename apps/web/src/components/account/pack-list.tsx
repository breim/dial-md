'use client'

import { useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { claimEndpoint, formatPackPrice, type ClaimPack } from '@/lib/claim'

export default function PackList({
  token,
  packs
}: {
  token: string
  packs: ClaimPack[]
}) {
  const [pendingPack, setPendingPack] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const buy = async (packId: string) => {
    if (pendingPack) {
      return
    }

    setPendingPack(packId)
    setError(null)

    try {
      const res = await fetch(claimEndpoint(token, '/checkout'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pack: packId })
      })
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.checkout_url) {
        setError(
          data?.error ?? 'Something went wrong. Please try again in a moment.'
        )
        setPendingPack(null)

        return
      }

      window.location.assign(data.checkout_url)
    } catch {
      setError('Something went wrong. Please try again in a moment.')
      setPendingPack(null)
    }
  }

  return (
    <div className="space-y-3">
      {packs.map(pack => (
        <Card key={pack.id}>
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <p className="font-semibold">{pack.name}</p>
              <p className="text-muted-foreground text-sm">
                {formatPackPrice(pack)}
              </p>
            </div>
            <Button
              onClick={() => buy(pack.id)}
              disabled={pendingPack !== null}
            >
              {pendingPack === pack.id ? 'Redirecting…' : 'Buy'}
            </Button>
          </CardContent>
        </Card>
      ))}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

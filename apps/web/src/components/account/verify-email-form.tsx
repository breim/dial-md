'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import AgreementNotice from '@/components/account/agreement-notice'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { claimEndpoint } from '@/lib/claim'

const GENERIC_ERROR = 'Something went wrong. Please try again in a moment.'

const verifyCode = async (
  token: string,
  code: string
): Promise<string | null> => {
  try {
    const res = await fetch(claimEndpoint(token, '/verify-email'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    })

    if (res.ok) {
      return null
    }

    const data = await res.json().catch(() => null)

    return data?.error ?? GENERIC_ERROR
  } catch {
    return GENERIC_ERROR
  }
}

export default function VerifyEmailForm({
  token,
  email
}: {
  token: string
  email: string
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setError(null)

    const code = String(new FormData(e.currentTarget).get('code') ?? '')
    const failure = await verifyCode(token, code)

    if (failure) {
      setError(failure)
    } else {
      router.refresh()
    }

    setPending(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Confirm your email</CardTitle>
        <CardDescription>
          We sent a verification code to <strong>{email}</strong>. Confirm it to
          unlock credit purchases.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              name="code"
              required
              maxLength={6}
              inputMode="numeric"
              placeholder="000000"
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? 'Confirming…' : 'Confirm'}
          </Button>
          <AgreementNotice action="confirming your email" />
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </form>
        <p className="text-muted-foreground text-sm">
          Didn&apos;t get it? Ask your agent to resend it (POST
          /api/v1/me/email).
        </p>
      </CardContent>
    </Card>
  )
}

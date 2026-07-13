'use client'

import { useState, type FormEvent } from 'react'

import AgreementNotice from '@/components/account/agreement-notice'
import CopyBlock from '@/components/account/copy-block'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { API_BASE_URL, SKILL_MD_URL } from '@/lib/site'

interface CreatedAccount {
  name: string
  email: string
  apiKey: string
  claimUrl: string
}

const agentPrompt = () =>
  `I've set up Dial.md so you can make phone calls for me. ` +
  `Read ${SKILL_MD_URL}. My API key is in the DIAL_API_KEY environment ` +
  `variable (never send it to any other domain). ` +
  `Check the balance with GET /api/v1/me/credits and wait until I ask for the first call.`

const createAccount = async (
  form: FormData
): Promise<CreatedAccount | null> => {
  const name = String(form.get('name') ?? '')
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase()
  const description = String(form.get('description') ?? '')

  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/agents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        email,
        ...(description ? { description } : {})
      })
    })

    if (!res.ok) {
      return null
    }

    const data = await res.json()

    return { name, email, apiKey: data.api_key, claimUrl: data.claim_url }
  } catch {
    return null
  }
}

function CreatedView({ account }: { account: CreatedAccount }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance">
          ✅ Account created
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-slate-600">
          Agent <strong className="text-ink">{account.name}</strong>
          <Badge variant="secondary">awaiting first payment</Badge>
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Save the key: shown only this once</CardTitle>
          <CardDescription>
            Keep it in the environment where your agent runs commands, so it
            never has to appear in the conversation:
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CopyBlock text={`export DIAL_API_KEY="${account.apiKey}"`} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Confirm your email and activate the account</CardTitle>
          <CardDescription>
            We sent a code to <strong>{account.email}</strong>. Enter it on the
            activation page to unlock credit purchases.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button asChild>
            <a href={account.claimUrl}>Confirm email and buy credits</a>
          </Button>
          <p className="text-muted-foreground text-sm">
            Keep the link: it is how you add credits later. Payments by Stripe.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Tell your agent</CardTitle>
          <CardDescription>Paste this into the conversation:</CardDescription>
        </CardHeader>
        <CardContent>
          <CopyBlock text={agentPrompt()} />
        </CardContent>
      </Card>
    </div>
  )
}

function AgentFields() {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="name">Agent name</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          placeholder="e.g. henrys-assistant"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Your email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          maxLength={254}
          placeholder="you@example.com"
        />
        <p className="text-muted-foreground text-sm">
          Used only to confirm the account and recover the key.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">
          Description{' '}
          <span className="text-muted-foreground font-normal">(optional)</span>
        </Label>
        <Input
          id="description"
          name="description"
          maxLength={500}
          placeholder="who it works for / what it does"
        />
      </div>
    </>
  )
}

export default function StartForm() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [created, setCreated] = useState<CreatedAccount | null>(null)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setError(false)

    const account = await createAccount(new FormData(e.currentTarget))

    if (account) {
      setCreated(account)
    } else {
      setError(true)
    }

    setPending(false)
  }

  if (created) {
    return <CreatedView account={created} />
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance">
          📞 Dial.md
        </h1>
        <p className="mt-3 leading-relaxed text-slate-600">
          Your AI agent makes real phone calls for you. Create its account in a
          minute: you keep the key, activate it with prepaid credits, and it
          only calls who you tell it to.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Create the agent&apos;s account</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <AgentFields />
            <Button type="submit" disabled={pending}>
              {pending ? 'Creating…' : 'Create account'}
            </Button>
            <AgreementNotice action="creating an account" />
            {error && (
              <Alert variant="destructive">
                <AlertDescription>
                  We couldn&apos;t create the account. Check your connection and
                  try again.
                </AlertDescription>
              </Alert>
            )}
          </form>
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-sm leading-relaxed">
        The account starts inactive, with no password and no payment method on
        file. We email you a confirmation code; you enter it on the activation
        page before buying credits.
      </p>
    </div>
  )
}

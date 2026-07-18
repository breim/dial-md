'use client'

import { useState } from 'react'

import {
  useAgentSession,
  type StartForm
} from '@/components/admin/use-agent-session'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'

const LANGUAGES = ['pt-BR', 'pt', 'en', 'es', 'fr', 'de', 'it']

const fieldClass =
  'border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:opacity-50'

type Session = ReturnType<typeof useAgentSession>

function Fields({
  form,
  setForm,
  editing
}: {
  form: StartForm
  setForm: (f: StartForm) => void
  editing: boolean
}) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="objective">Objective</Label>
        <textarea
          id="objective"
          className={fieldClass}
          rows={3}
          disabled={!editing}
          value={form.objective}
          onChange={e => setForm({ ...form, objective: e.target.value })}
          placeholder="e.g. Ask the pharmacy if they have ibuprofen 400mg and the price."
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="context">
          Context{' '}
          <span className="text-muted-foreground font-normal">(optional)</span>
        </Label>
        <textarea
          id="context"
          className={fieldClass}
          rows={2}
          disabled={!editing}
          value={form.context}
          onChange={e => setForm({ ...form, context: e.target.value })}
          placeholder="Background the agent may use."
        />
      </div>
    </>
  )
}

function MetaRow({
  form,
  setForm,
  editing
}: {
  form: StartForm
  setForm: (f: StartForm) => void
  editing: boolean
}) {
  return (
    <div className="flex gap-4">
      <div className="flex-1 space-y-2">
        <Label htmlFor="language">Language</Label>
        <select
          id="language"
          className={fieldClass}
          disabled={!editing}
          value={form.language}
          onChange={e => setForm({ ...form, language: e.target.value })}
        >
          {LANGUAGES.map(l => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div className="w-32 space-y-2">
        <Label htmlFor="minutes">Max minutes</Label>
        <input
          id="minutes"
          type="number"
          min={1}
          max={15}
          className={fieldClass}
          disabled={!editing}
          value={form.maxMinutes}
          onChange={e =>
            setForm({ ...form, maxMinutes: Number(e.target.value) })
          }
        />
      </div>
    </div>
  )
}

function Controls({ session, form }: { session: Session; form: StartForm }) {
  const { phase } = session

  return (
    <div className="flex flex-wrap items-center gap-3">
      {phase === 'idle' && (
        <Button
          onClick={() => session.start(form)}
          disabled={!form.objective.trim()}
        >
          Start talking
        </Button>
      )}
      {phase === 'connecting' && <Button disabled>Connecting…</Button>}
      {phase === 'live' && (
        <>
          <Button
            variant="secondary"
            onClick={() => session.setMuted(!session.muted)}
          >
            {session.muted ? 'Unmute mic' : 'Mute mic'}
          </Button>
          <Button variant="destructive" onClick={session.hangup}>
            Hang up
          </Button>
          <Badge variant="secondary">🔴 Live</Badge>
        </>
      )}
      {phase === 'ended' && <Button onClick={session.reset}>New test</Button>}
      {session.endRequested && <Badge>agent called end_call</Badge>}
    </div>
  )
}

function QuestionCard({ session }: { session: Session }) {
  const [answer, setAnswer] = useState('')

  if (!session.question) {
    return null
  }

  const send = () => {
    if (answer.trim()) {
      session.answer(answer.trim())
      setAnswer('')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agent asks the supervisor</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-700">{session.question}</p>
        <div className="flex gap-3">
          <input
            className={fieldClass}
            value={answer}
            onChange={e => setAnswer(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send()}
            placeholder="Answer as the supervisor — you have ~20s"
          />
          <Button onClick={send} disabled={!answer.trim()}>
            Answer
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function TranscriptCard({ turns }: { turns: Session['transcript'] }) {
  if (turns.length === 0) {
    return null
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Transcript</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {turns.map((turn, i) => (
          <div key={i} className="text-sm">
            <span
              className={
                turn.role === 'agent'
                  ? 'text-brand-600 font-semibold'
                  : 'text-ink font-semibold'
              }
            >
              {turn.role === 'agent' ? 'Agent' : 'You'}:{' '}
            </span>
            <span className="text-slate-700">{turn.text}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function AgentTestConsole() {
  const session = useAgentSession()
  const [form, setForm] = useState<StartForm>({
    objective: '',
    context: '',
    language: 'pt-BR',
    maxMinutes: 5
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance">
          🎙️ Agent test console
        </h1>
        <p className="mt-3 leading-relaxed text-slate-600">
          Talk to the voice agent from your browser — same prompt, greeting, and
          end_call behavior as a real call, no phone dialed. Local debugging
          only.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Call setup</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Fields
            form={form}
            setForm={setForm}
            editing={session.phase === 'idle'}
          />
          <MetaRow
            form={form}
            setForm={setForm}
            editing={session.phase === 'idle'}
          />
          <Controls session={session} form={form} />
          {session.error && (
            <Alert variant="destructive">
              <AlertDescription>{session.error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <QuestionCard session={session} />

      <TranscriptCard turns={session.transcript} />
    </div>
  )
}

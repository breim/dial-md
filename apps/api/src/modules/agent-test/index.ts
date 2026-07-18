import { Elysia } from 'elysia'

import { config } from '@/config'
import type { StartCallInput } from '@/modules/calls/provider'
import {
  ANSWER_TIMEOUT_MS,
  NO_ANSWER_FALLBACK
} from '@/modules/calls/supervisor'
import {
  buildSessionSetup,
  createSessionHooks,
  handleRealtimeMessage,
  isEndCallInvocation
} from '@/providers/xai-session'

const REALTIME_MODEL = process.env.XAI_REALTIME_MODEL ?? 'grok-voice-latest'
const REALTIME_URL = `wss://api.x.ai/v1/realtime?model=${REALTIME_MODEL}`
const AUDIO_FORMAT = { type: 'audio/pcm', rate: 24000 } as const

type WsLike = { id: string; send(data: string): void }

interface StartMessage {
  objective: string
  context?: string
  language: string
  maxDurationMinutes: number
}

interface Session {
  xai: WebSocket
  hooks: ReturnType<typeof createSessionHooks>
  capTimer: ReturnType<typeof setTimeout>
  pendingQuestion?: { resolve(answer: string): void }
}

const sessions = new Map<string, Session>()

// The browser path streams audio over this WebSocket, so the session must
// negotiate a wire audio format — something the SIP-bridged production path
// never does (SIP carries the audio). Everything else (instructions, greeting,
// voice, end_call tool, turn detection) is reused verbatim from the real call.
function buildBrowserSetup(input: StartCallInput) {
  const [setup, responseCreate] = buildSessionSetup(input)

  return [
    {
      type: 'session.update' as const,
      session: {
        ...setup.session,
        audio: {
          input: {
            ...setup.session.audio.input,
            format: AUDIO_FORMAT,
            transport: 'json',
            transcription: {
              ...setup.session.audio.input.transcription,
              model: 'grok-transcribe'
            }
          },
          output: { format: AUDIO_FORMAT, transport: 'json' }
        }
      }
    },
    responseCreate
  ]
}

function parseStart(m: Record<string, unknown>): StartMessage | null {
  const objective = typeof m.objective === 'string' ? m.objective.trim() : ''

  if (!objective) {
    return null
  }

  const minutes = Number(m.maxDurationMinutes)

  return {
    objective,
    context:
      typeof m.context === 'string' && m.context.trim() ? m.context : undefined,
    language:
      typeof m.language === 'string' && m.language ? m.language : 'pt-BR',
    maxDurationMinutes: Number.isFinite(minutes)
      ? Math.min(Math.max(minutes, 1), 15)
      : 5
  }
}

const isFinalTranscript = (type: string) =>
  type.endsWith('.completed') || type.endsWith('.done')

function toBrowserEvent(p: Record<string, unknown>): object | null {
  const type = p.type as string

  if (
    type === 'response.output_audio.delta' ||
    type === 'response.audio.delta'
  ) {
    return { type: 'audio', data: p.delta ?? p.audio }
  }

  if (type === 'response.output_audio_transcript.delta') {
    return { type: 'transcript', role: 'agent', delta: p.delta }
  }

  if (type === 'response.output_audio_transcript.done') {
    return { type: 'transcript', role: 'agent', done: true, text: p.transcript }
  }

  if (type.includes('input_audio_transcription')) {
    return {
      type: 'transcript',
      role: 'user',
      delta: p.delta,
      text: p.transcript,
      done: isFinalTranscript(type)
    }
  }

  if (isEndCallInvocation(p)) {
    return { type: 'end_call' }
  }

  if (type === 'session.updated') {
    return { type: 'ready' }
  }

  if (type === 'error') {
    return { type: 'error', message: JSON.stringify(p.error) }
  }

  return null
}

function forwardToBrowser(ws: WsLike, raw: unknown) {
  const p = safeParse(String(raw))

  if (!p || typeof p.type !== 'string') {
    return
  }

  const event = toBrowserEvent(p)

  if (event) {
    ws.send(JSON.stringify(event))
  }
}

function startXaiSession(ws: WsLike, apiKey: string, start: StartMessage) {
  const input: StartCallInput = {
    callId: `agent-test-${ws.id}`,
    toNumber: '',
    region: 'us',
    objective: start.objective,
    context: start.context,
    language: start.language,
    maxDurationMinutes: start.maxDurationMinutes
  }

  const xai = new WebSocket(REALTIME_URL, {
    headers: { authorization: `Bearer ${apiKey}` }
  } as unknown as string[])

  const startedAt = Date.now()
  const log = (message: string) =>
    console.warn(
      `agent-test ${ws.id} +${((Date.now() - startedAt) / 1000).toFixed(1)}s ${message}`
    )

  const hooks = createSessionHooks(xai, () => onHangup(ws, 'end_call'), log, {
    resolveSupervisor: question => awaitOperatorAnswer(ws, question)
  })
  const transcript: { role: 'user' | 'agent'; message: string }[] = []

  const capTimer = setTimeout(() => {
    log('max duration reached, hanging up')
    onHangup(ws, 'max_duration')
  }, start.maxDurationMinutes * 60_000)

  sessions.set(ws.id, { xai, hooks, capTimer })

  xai.addEventListener('open', () => {
    for (const message of buildBrowserSetup(input)) {
      xai.send(JSON.stringify(message))
    }
  })

  xai.addEventListener('message', event => {
    forwardToBrowser(ws, event.data)
    handleRealtimeMessage(event.data, transcript, log, hooks)
  })

  xai.addEventListener('close', () =>
    ws.send(JSON.stringify({ type: 'ended', reason: 'closed' }))
  )

  xai.addEventListener('error', () =>
    ws.send(JSON.stringify({ type: 'error', message: 'xAI connection error' }))
  )
}

// The browser operator plays supervisor: the question lands in the console
// UI and the typed reply resolves the model's pending function call.
function awaitOperatorAnswer(ws: WsLike, question: string): Promise<string> {
  return new Promise(resolve => {
    const session = sessions.get(ws.id)

    if (!session) {
      resolve(NO_ANSWER_FALLBACK)

      return
    }

    ws.send(JSON.stringify({ type: 'question', text: question }))

    const timer = setTimeout(() => {
      session.pendingQuestion = undefined
      resolve(NO_ANSWER_FALLBACK)
    }, ANSWER_TIMEOUT_MS)

    session.pendingQuestion = {
      resolve: answer => {
        clearTimeout(timer)
        session.pendingQuestion = undefined
        resolve(answer)
      }
    }
  })
}

function handleAnswer(ws: WsLike, msg: Record<string, unknown>) {
  const answer = typeof msg.text === 'string' ? msg.text.trim() : ''
  const pending = sessions.get(ws.id)?.pendingQuestion

  if (pending && answer) {
    pending.resolve(answer)
  }
}

function handleStart(ws: WsLike, msg: Record<string, unknown>) {
  if (sessions.has(ws.id)) {
    return
  }

  const start = parseStart(msg)

  if (!start) {
    ws.send(JSON.stringify({ type: 'error', message: 'objective is required' }))

    return
  }

  const apiKey = config.xai.apiKey

  if (!apiKey) {
    ws.send(
      JSON.stringify({
        type: 'error',
        message: 'XAI_API_KEY is not configured'
      })
    )

    return
  }

  startXaiSession(ws, apiKey, start)
}

function handleAudio(ws: WsLike, msg: Record<string, unknown>) {
  const session = sessions.get(ws.id)
  const data = typeof msg.data === 'string' ? msg.data : ''

  if (session && data && session.xai.readyState === WebSocket.OPEN) {
    session.xai.send(
      JSON.stringify({
        type: 'input_audio_buffer.append',
        audio: data,
        delta: data
      })
    )
  }
}

export const agentTestRoutes = new Elysia({ prefix: '/api/v1' }).ws(
  '/agent-test/ws',
  {
    open(ws) {
      ws.send(JSON.stringify({ type: 'connected' }))
    },

    message(ws, raw) {
      const msg =
        typeof raw === 'string'
          ? safeParse(raw)
          : (raw as Record<string, unknown>)

      if (!msg || typeof msg.type !== 'string') {
        return
      }

      if (msg.type === 'start') {
        handleStart(ws, msg)
      } else if (msg.type === 'audio') {
        handleAudio(ws, msg)
      } else if (msg.type === 'answer') {
        handleAnswer(ws, msg)
      } else if (msg.type === 'hangup') {
        teardown(ws.id)
        ws.send(JSON.stringify({ type: 'ended', reason: 'hangup' }))
      }
    },

    close(ws) {
      teardown(ws.id)
    }
  }
)

function onHangup(ws: WsLike, reason: string) {
  ws.send(JSON.stringify({ type: 'ended', reason }))
  teardown(ws.id)
}

function teardown(id: string) {
  const session = sessions.get(id)

  if (!session) {
    return
  }

  sessions.delete(id)
  clearTimeout(session.capTimer)
  session.pendingQuestion?.resolve(NO_ANSWER_FALLBACK)
  session.hooks.dispose()

  try {
    session.xai.close()
  } catch {
    // already closed
  }
}

function safeParse(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return null
  }
}

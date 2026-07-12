import type { StartCallInput } from '@/modules/calls/provider'
import { buildSystemPrompt } from '@/modules/calls/prompt'

const REALTIME_URL = 'wss://api.x.ai/v1/realtime'
const CALLS_URL = 'https://api.x.ai/v1/realtime/calls'

interface TranscriptEntry {
  role: 'user' | 'agent'
  message: string
}

let apiKey = ''
const pendingByCallId = new Map<string, StartCallInput>()
const callIdBySid = new Map<string, string>()
const transcriptsByCallId = new Map<string, TranscriptEntry[]>()

export function initXaiSessions(key: string) {
  apiKey = key
}

export function registerPendingCall(input: StartCallInput) {
  pendingByCallId.set(input.callId, input)
}

export function discardPendingCall(callId: string) {
  pendingByCallId.delete(callId)
}

export function bindCallSid(callId: string, callSid: string) {
  callIdBySid.set(callSid, callId)
}

export function transcriptForSid(callSid: string): TranscriptEntry[] | null {
  const callId = callIdBySid.get(callSid)

  return (callId && transcriptsByCallId.get(callId)) || null
}

async function hangup(xaiCallId: string) {
  await fetch(`${CALLS_URL}/${xaiCallId}/hangup`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}` }
  }).catch(() => null)
}

// Event names follow the OpenAI-compatible realtime shape the xAI docs
// describe; they are matched loosely until pinned against a live call.
function collectTranscript(event: {
  type?: string
  transcript?: string
}): TranscriptEntry | null {
  if (typeof event.type !== 'string' || typeof event.transcript !== 'string') {
    return null
  }

  if (event.type.includes('input_audio_transcription')) {
    return { role: 'user', message: event.transcript }
  }

  if (event.type.startsWith('response.') && event.type.includes('transcript')) {
    return { role: 'agent', message: event.transcript }
  }

  return null
}

export function attachXaiCall(
  xaiCallId: string,
  dialmdCallId: string | null
): boolean {
  // Fallback when the SIP header is not echoed back by xAI: with a single
  // pending call there is no ambiguity.
  const callId =
    dialmdCallId ??
    (pendingByCallId.size === 1 ? [...pendingByCallId.keys()][0] : null)
  const input = callId ? pendingByCallId.get(callId) : undefined

  if (!callId || !input) {
    return false
  }

  pendingByCallId.delete(callId)

  const transcript: TranscriptEntry[] = []

  transcriptsByCallId.set(callId, transcript)

  // Bun extends the WebSocket constructor with an options bag for headers;
  // the DOM typings only know the protocols overload.
  const ws = new WebSocket(`${REALTIME_URL}?call_id=${xaiCallId}`, {
    headers: { authorization: `Bearer ${apiKey}` }
  } as unknown as string[])
  const capTimer = setTimeout(
    () => void hangup(xaiCallId),
    input.maxDurationMinutes * 60_000
  )

  ws.addEventListener('open', () => {
    ws.send(
      JSON.stringify({
        type: 'session.update',
        session: {
          instructions: buildSystemPrompt(input),
          voice: 'eve',
          audio: {
            input: {
              transcription: {
                language_hint: input.language.split('-')[0].toLowerCase()
              }
            }
          }
        }
      })
    )
    ws.send(JSON.stringify({ type: 'response.create' }))
  })

  ws.addEventListener('message', event => {
    try {
      const entry = collectTranscript(JSON.parse(String(event.data)))

      if (entry) {
        transcript.push(entry)
      }
    } catch {
      // Non-JSON frames carry no transcript.
    }
  })

  ws.addEventListener('close', () => clearTimeout(capTimer))
  ws.addEventListener('error', () => clearTimeout(capTimer))

  return true
}

import type { StartCallInput } from '@/modules/calls/provider'
import { buildFirstMessage, buildSystemPrompt } from '@/modules/calls/prompt'

const REALTIME_URL = 'wss://api.x.ai/v1/realtime'
const CALLS_URL = 'https://api.x.ai/v1/realtime/calls'

// Margin between the final response event and the hangup: xAI streams SIP
// audio roughly in real time, so response.done lands near the end of
// playback, but the tail of the audio still needs to drain to the phone.
const AUDIO_DRAIN_MS = 2000

// Once the model has tried to end the call, a quiet line means the goodbye
// already happened and the second end_call is not coming: hang up instead of
// billing idle minutes until the max-duration cap.
const END_INTENT_IDLE_MS = 15_000

// Caller silence after which xAI re-engages the model ("still there?").
// Must stay well below END_INTENT_IDLE_MS only while active: it is switched
// off at the first end_call so nudges never keep resetting the idle watchdog.
const IDLE_NUDGE_MS = 5000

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

// Only final transcription events are stored: each utterance also streams
// partial variants (delta/segment) carrying the same text, which previously
// produced duplicated entries like "Sim." three times per answer.
function collectTranscript(event: {
  type?: string
  transcript?: string
}): TranscriptEntry | null {
  if (typeof event.type !== 'string' || typeof event.transcript !== 'string') {
    return null
  }

  if (!event.type.endsWith('.completed') && !event.type.endsWith('.done')) {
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

interface SessionUpdateMessage {
  type: 'session.update'
  session: {
    instructions: string
    voice: string
    turn_detection: { type: 'server_vad'; idle_timeout_ms: number }
    audio: { input: { transcription: { language_hint: string } } }
    tools: {
      type: 'function'
      name: string
      description: string
      parameters: { type: 'object'; properties: Record<string, never> }
    }[]
  }
}

// xAI's raw realtime API has no built-in hangup: the model signals intent by
// calling this client-defined tool and the backend performs the actual hangup.
export function isEndCallInvocation(event: {
  type?: string
  name?: string
}): boolean {
  return (
    event.type === 'response.function_call_arguments.done' &&
    event.name === 'end_call'
  )
}

interface ResponseCreateMessage {
  type: 'response.create'
}

// Per the xAI SIP docs the agent only starts speaking after response.create.
// The disclosure greeting is pinned verbatim in the instructions rather than
// sent as a force_message: forced turns are spoken but never enter the
// model's context, which left the session undriven (live calls died ~13s in
// with the model never responding to the callee).
export function buildSessionSetup(
  input: StartCallInput
): [SessionUpdateMessage, ResponseCreateMessage] {
  const instructions = [
    buildSystemPrompt(input),
    `Open the call by saying exactly: "${buildFirstMessage(input.language)}" Then wait for the person's answer.`,
    'If the line goes quiet and you are prompted to re-engage, briefly ' +
      'check the person is still there and continue from where you left off.',
    'To hang up: first deliver everything the objective requires, in full ' +
      '(if it asks you to recite, sing, or read something, speak the entire ' +
      'text; if it asks for a conversation, let it wind down naturally), ' +
      'then say a brief goodbye and call the end_call function. Never ' +
      'call end_call before the objective is fully delivered or clearly ' +
      'impossible.'
  ].join('\n\n')

  return [
    {
      type: 'session.update',
      session: {
        instructions,
        voice: 'carina',
        turn_detection: { type: 'server_vad', idle_timeout_ms: IDLE_NUDGE_MS },
        audio: {
          input: {
            transcription: {
              language_hint: input.language.split('-')[0].toLowerCase()
            }
          }
        },
        tools: [
          {
            type: 'function',
            name: 'end_call',
            description:
              'Hang up the phone call. Before calling this, verify you have already spoken, on this call, every element the objective requires — including reciting any full text it contains. If anything is missing, do not call this yet: deliver it first. Prior calls or attempts never count as delivery.',
            parameters: { type: 'object', properties: {} }
          }
        ]
      }
    },
    { type: 'response.create' }
  ]
}

const isNoiseEvent = (type: string) =>
  type.includes('delta') || type.includes('audio_buffer') || type === 'ping'

const isActivityEvent = (type: string) =>
  type === 'response.created' ||
  type === 'conversation.item.input_audio_transcription.completed'

export function handleRealtimeMessage(
  raw: unknown,
  transcript: TranscriptEntry[],
  log: (message: string) => void,
  hooks: {
    onEndCall: (functionCallId?: string) => void
    onActivity: () => void
    onResponseDone: () => void
  }
) {
  try {
    const parsed = JSON.parse(String(raw)) as {
      type?: string
      name?: string
      transcript?: string
      call_id?: string
    }
    const type = parsed.type ?? ''

    if (type === 'error') {
      log(`realtime error: ${String(raw)}`)

      return
    }

    if (type && !isNoiseEvent(type)) {
      log(type + (parsed.name ? ` name=${parsed.name}` : ''))
    }

    if (isActivityEvent(type)) {
      hooks.onActivity()
    }

    if (type === 'response.done') {
      hooks.onResponseDone()

      return
    }

    if (isEndCallInvocation(parsed)) {
      hooks.onEndCall(parsed.call_id)

      return
    }

    const entry = collectTranscript(parsed)

    if (entry) {
      transcript.push(entry)
    }
  } catch {
    // Non-JSON frames carry no transcript.
  }
}

// Live calls showed the model bailing out on its first substantive turn
// (short greeting + end_call, objective undelivered) whenever the client
// agent's context mentioned earlier attempts; instruction-level counters
// failed. Rejecting the first end_call with this tool output at the decision
// point reliably redirects the model to deliver the objective first.
const END_CALL_BOUNCE =
  'NOT HUNG UP. Verify the objective was fully delivered on THIS call: ' +
  'recite or read any full text it contains, and for conversational ' +
  'objectives make sure the conversation actually ran its course instead ' +
  'of being cut short. If anything is missing, continue now. Once it is ' +
  'truly complete, say goodbye and call end_call again in that same turn. ' +
  'If the person declined or the objective is impossible, call end_call ' +
  'again to confirm.'

export function createSessionHooks(
  ws: { send(data: string): void },
  onHangup: () => void,
  log: (message: string) => void,
  timings: { drainMs?: number; idleMs?: number } = {}
) {
  const drainMs = timings.drainMs ?? AUDIO_DRAIN_MS
  const idleMs = timings.idleMs ?? END_INTENT_IDLE_MS
  let endCallBounced = false
  let hangupRequested = false
  let endIntentSeen = false
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  return {
    onEndCall: (functionCallId?: string) => {
      if (!endIntentSeen) {
        endIntentSeen = true
        // From here the idle watchdog governs the quiet line; a server nudge
        // would keep resetting it and hold the call open forever.
        ws.send(
          JSON.stringify({
            type: 'session.update',
            session: { turn_detection: { type: 'server_vad' } }
          })
        )
      }

      if (endCallBounced || !functionCallId) {
        hangupRequested = true
        log('end_call accepted, hanging up after the response ends')

        return
      }

      endCallBounced = true
      log('end_call bounced: asked the model to confirm full delivery')
      ws.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: functionCallId,
            output: END_CALL_BOUNCE
          }
        })
      )
      ws.send(JSON.stringify({ type: 'response.create' }))
    },
    onActivity: () => clearTimeout(idleTimer),
    onResponseDone: () => {
      if (hangupRequested) {
        hangupRequested = false
        clearTimeout(idleTimer)
        log(`response ended, hanging up in ${drainMs}ms`)
        setTimeout(onHangup, drainMs)

        return
      }

      if (endIntentSeen) {
        clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
          log('quiet after goodbye, hanging up')
          onHangup()
        }, idleMs)
      }
    },
    dispose: () => clearTimeout(idleTimer)
  }
}

export function attachXaiCall(
  xaiCallId: string,
  dialmdCallId: string | null
): string | null {
  // Fallback when the SIP header is not echoed back by xAI: with a single
  // pending call there is no ambiguity.
  const callId =
    dialmdCallId ??
    (pendingByCallId.size === 1 ? [...pendingByCallId.keys()][0] : null)
  const input = callId ? pendingByCallId.get(callId) : undefined

  if (!callId || !input) {
    return null
  }

  pendingByCallId.delete(callId)

  const transcript: TranscriptEntry[] = []

  transcriptsByCallId.set(callId, transcript)

  // Bun extends the WebSocket constructor with an options bag for headers;
  // the DOM typings only know the protocols overload.
  const ws = new WebSocket(`${REALTIME_URL}?call_id=${xaiCallId}`, {
    headers: { authorization: `Bearer ${apiKey}` }
  } as unknown as string[])
  const startedAt = Date.now()
  const log = (message: string) =>
    console.warn(
      `xai call ${callId} +${((Date.now() - startedAt) / 1000).toFixed(1)}s ${message}`
    )
  const capTimer = setTimeout(() => {
    log('max duration reached, hanging up')
    void hangup(xaiCallId)
  }, input.maxDurationMinutes * 60_000)

  ws.addEventListener('open', () => {
    log('websocket open')

    for (const message of buildSessionSetup(input)) {
      ws.send(JSON.stringify(message))
    }
  })

  // The end_call invocation arrives at generation speed while the phone
  // audio plays out in real time: hanging up immediately clips whatever is
  // still playing, so the hangup waits for the enclosing response to finish.
  const hooks = createSessionHooks(ws, () => void hangup(xaiCallId), log)

  ws.addEventListener('message', event =>
    handleRealtimeMessage(event.data, transcript, log, hooks)
  )

  ws.addEventListener('close', event => {
    log(`websocket closed code=${event.code} reason=${event.reason}`)
    clearTimeout(capTimer)
    hooks.dispose()
  })
  ws.addEventListener('error', () => {
    console.error(`xai call ${callId} websocket error`)
    clearTimeout(capTimer)
  })

  return callId
}

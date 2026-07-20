import { and, eq, isNull } from 'drizzle-orm'

import { db } from '@/db/client'
import { calls } from '@/db/schema'
import type { StartCallInput } from '@/modules/calls/provider'
import { buildFirstMessage, buildSystemPrompt } from '@/modules/calls/prompt'
import {
  ANSWER_TIMEOUT_MS,
  askSupervisor,
  NO_ANSWER_FALLBACK
} from '@/modules/calls/supervisor'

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

// After the socket closes, memory is kept long enough for late reconcile
// polls (ZOMBIE_GRACE_MS territory); beyond that the DB copy is
// authoritative and the maps would only leak.
const MEMORY_RETENTION_MS = 10 * 60_000

interface TranscriptEntry {
  role: 'user' | 'agent'
  message: string
  itemId?: string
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
  // Twilio may dial without the xAI SIP leg ever arriving (busy, no answer):
  // drop the entry once it can no longer legitimately attach.
  setTimeout(
    () => pendingByCallId.delete(input.callId),
    input.maxDurationMinutes * 60_000 + MEMORY_RETENTION_MS
  )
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
export function collectTranscript(event: {
  type?: string
  transcript?: string
  item_id?: string
}): TranscriptEntry | null {
  if (typeof event.type !== 'string' || typeof event.transcript !== 'string') {
    return null
  }

  if (!event.type.endsWith('.completed') && !event.type.endsWith('.done')) {
    return null
  }

  const itemId = typeof event.item_id === 'string' ? event.item_id : undefined

  if (event.type.includes('input_audio_transcription')) {
    return { role: 'user', message: event.transcript, itemId }
  }

  if (event.type.startsWith('response.') && event.type.includes('transcript')) {
    return { role: 'agent', message: event.transcript, itemId }
  }

  return null
}

// xAI emits input_audio_transcription.completed once per revision of the same
// utterance — six for one sentence in an observed session — each carrying the
// full text so far rather than an increment. Keyed by item id the newest
// revision overwrites the earlier ones instead of stacking up.
function appendTranscript(
  transcript: TranscriptEntry[],
  entry: TranscriptEntry
): boolean {
  const last = transcript[transcript.length - 1]

  if (entry.itemId && last?.itemId === entry.itemId) {
    if (last.message === entry.message) {
      return false
    }

    transcript[transcript.length - 1] = entry

    return true
  }

  transcript.push(entry)

  return true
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
      parameters: {
        type: 'object'
        properties: Record<string, { type: string; description: string }>
        required?: string[]
      }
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

export function isAskSupervisorInvocation(event: {
  type?: string
  name?: string
}): boolean {
  return (
    event.type === 'response.function_call_arguments.done' &&
    event.name === 'ask_supervisor'
  )
}

interface ResponseCreateMessage {
  type: 'response.create'
}

const SESSION_TOOLS: SessionUpdateMessage['session']['tools'] = [
  {
    type: 'function',
    name: 'end_call',
    description:
      'Hang up the phone call. Before calling this, verify you have already spoken, on this call, every element the objective requires — including reciting any full text it contains. Check that against what you yourself already said, never by re-asking the person: anything spoken and acknowledged on this call is done. If anything is missing, do not call this yet: deliver it first. Prior calls or attempts never count as delivery.',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description:
            'Why the call is ending. "delivered" — the objective was carried out in full on this call. "declined" — the person asked you to stop, refused to talk to an AI, or turned the request down. "impossible" — the objective cannot be achieved on this call. Answer for what actually happened: "declined" and "impossible" hang up at once, so claiming either with the objective still deliverable abandons the call.'
        }
      },
      required: ['reason']
    }
  },
  {
    type: 'function',
    name: 'ask_supervisor',
    description: `Ask your supervisor — the customer who commissioned this call — for a detail or decision the objective does not cover. Call this only when the detail has actually become necessary on the call, usually because the person asked for it — never preemptively at the start. Bundle every missing detail into one question. Invoke this in the same turn as your announcement: one utterance, in the call language, saying you will check and asking the person to hold on a moment — then call immediately, so the wait never starts unannounced. If you must speak again while waiting, a brief "still checking" is enough — never repeat the announcement. The reply can take up to ${ANSWER_TIMEOUT_MS / 1000} seconds and arrives silently: the person on the phone cannot hear your supervisor and your supervisor cannot hear the call, so never speak a question meant for your supervisor aloud — if the reply still leaves something missing, call this function again. Also call this before accepting or declining any change the person proposes to the request: the hold-on announcement replaces your answer until the reply arrives. Never invent the answer yourself.`,
    parameters: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description:
            'The question for your supervisor, with enough context to be answered.'
        }
      },
      required: ['question']
    }
  }
]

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
    `Open the call by saying exactly: "${buildFirstMessage(input.language)}" and, still in that same turn, state the purpose of the call with the details you already have — a missing detail never delays or blocks the opening, and you never consult your supervisor before opening. Then wait for the person's answer.`,
    'If the line goes quiet and you are prompted to re-engage, briefly ' +
      'check the person is still there and continue from where you left off.',
    'Consult your supervisor only at the moment a missing detail or ' +
      'decision actually becomes needed — usually because the person asked ' +
      'for it — never preemptively at the start of the call. When that ' +
      'moment comes, announce it in one short sentence that already ' +
      'includes the hold-on request ("I will check with my customer — one ' +
      'moment, please") and call the ask_supervisor function in that same ' +
      'turn with every missing detail bundled into one question — never ' +
      'split the announcement across turns, and if you must speak again ' +
      'while waiting, a brief "still checking" is enough; do not repeat ' +
      'the announcement. The same applies when they propose a change to the ' +
      'request (another time, place or price): the announcement replaces ' +
      'your answer — never voice agreement or refusal before the reply ' +
      'arrives. Its reply arrives silently — the person on the phone ' +
      'hears only what you speak — so use the reply to continue your ' +
      'request with them, and route any follow-up question for your ' +
      'supervisor through the function again. Never ask the person ' +
      'you called for it and never make it up.',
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
            // Pinned for the whole call on purpose: grok-voice hears the
            // audio directly and switches languages regardless of this hint,
            // which only biases the stored transcription. Updating it on a
            // mid-call switch would need per-utterance language detection
            // (transcription events carry no language field) for a marginal
            // gain in the rare switched-language transcript.
            transcription: {
              language_hint: input.language.split('-')[0].toLowerCase()
            }
          }
        },
        tools: SESSION_TOOLS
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
    onEndCall: (functionCallId?: string, rawArguments?: string) => void
    onAskSupervisor: (functionCallId?: string, rawArguments?: string) => void
    onActivity: () => void
    onResponseDone: () => void
  }
): boolean {
  try {
    const parsed = JSON.parse(String(raw)) as {
      type?: string
      name?: string
      transcript?: string
      item_id?: string
      call_id?: string
      arguments?: string
    }
    const type = parsed.type ?? ''

    if (type === 'error') {
      log(`realtime error: ${String(raw)}`)

      return false
    }

    if (type && !isNoiseEvent(type)) {
      log(type + (parsed.name ? ` name=${parsed.name}` : ''))
    }

    if (isActivityEvent(type)) {
      hooks.onActivity()
    }

    if (type === 'response.done') {
      hooks.onResponseDone()

      return false
    }

    if (isEndCallInvocation(parsed)) {
      hooks.onEndCall(parsed.call_id, parsed.arguments)

      return false
    }

    if (isAskSupervisorInvocation(parsed)) {
      hooks.onAskSupervisor(parsed.call_id, parsed.arguments)

      return false
    }

    const entry = collectTranscript(parsed)

    return entry ? appendTranscript(transcript, entry) : false
  } catch {
    // Non-JSON frames carry no transcript.
    return false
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
  'of being cut short. If anything is missing, continue now and deliver ' +
  'it, then say goodbye and call end_call again. If everything was ' +
  'already delivered and your goodbye was said, call end_call again ' +
  'immediately WITHOUT speaking — no second goodbye, no extra closing ' +
  'line. If the person declined or the objective is impossible, also ' +
  'call end_call again without speaking.'

type EndReason = 'delivered' | 'declined' | 'impossible'

// Unparseable or absent arguments fall back to the bounced path: the bounce is
// the safe default, since it costs a turn but never abandons the objective.
function parseEndReason(rawArguments?: string): EndReason {
  try {
    const parsed = JSON.parse(rawArguments ?? '') as { reason?: unknown }

    return parsed.reason === 'declined' || parsed.reason === 'impossible'
      ? parsed.reason
      : 'delivered'
  } catch {
    return 'delivered'
  }
}

function parseSupervisorQuestion(rawArguments?: string): string | null {
  try {
    const parsed = JSON.parse(rawArguments ?? '') as { question?: unknown }

    return typeof parsed.question === 'string' && parsed.question.trim()
      ? parsed.question
      : null
  } catch {
    return null
  }
}

function resolveSupervisorReply(
  rawArguments: string | undefined,
  resolveSupervisor?: (question: string) => Promise<string>
): Promise<string> {
  const question = parseSupervisorQuestion(rawArguments)

  return question && resolveSupervisor
    ? resolveSupervisor(question).catch(() => NO_ANSWER_FALLBACK)
    : Promise.resolve(NO_ANSWER_FALLBACK)
}

const nudgeUpdate = (idleTimeoutMs?: number) =>
  JSON.stringify({
    type: 'session.update',
    session: {
      turn_detection: idleTimeoutMs
        ? { type: 'server_vad', idle_timeout_ms: idleTimeoutMs }
        : { type: 'server_vad' }
    }
  })

// The drain window exists for audio already in flight. Server VAD left on
// through it lets whatever the person says next open a whole new response
// mid-hangup — observed as a response.created 1.8s into a 2s drain.
const turnDetectionOffUpdate = () =>
  JSON.stringify({
    type: 'session.update',
    session: { turn_detection: null }
  })

function bounceEndCall(
  ws: { send(data: string): void },
  functionCallId: string
) {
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
}

// Guidance rides on the tool output because instructions at the decision
// point stick where preamble rules drift (see END_CALL_BOUNCE): consuming
// the reply is exactly when the model confuses the silent supervisor
// channel with the spoken call.
function sendSupervisorReply(
  ws: { send(data: string): void },
  functionCallId: string,
  reply: string,
  delivery: { log: (message: string) => void; restoreNudge: boolean }
) {
  delivery.log('supervisor reply delivered to the model')

  const output =
    `${reply}\n(This reply was silent — the person on the phone did ` +
    'not hear it. Relay what matters and continue the call as the ' +
    'caller; if a detail is still missing, call ask_supervisor ' +
    'again instead of asking the person.)'

  // The call may have hung up during the wait.
  try {
    ws.send(
      JSON.stringify({
        type: 'conversation.item.create',
        item: {
          type: 'function_call_output',
          call_id: functionCallId,
          output
        }
      })
    )
    ws.send(JSON.stringify({ type: 'response.create' }))

    if (delivery.restoreNudge) {
      ws.send(nudgeUpdate(IDLE_NUDGE_MS))
    }
  } catch {
    // Socket closed mid-wait; nothing left to drive.
  }
}

export function createSessionHooks(
  ws: { send(data: string): void },
  onHangup: () => void,
  log: (message: string) => void,
  options: {
    drainMs?: number
    idleMs?: number
    resolveSupervisor?: (question: string) => Promise<string>
  } = {}
) {
  const drainMs = options.drainMs ?? AUDIO_DRAIN_MS
  const idleMs = options.idleMs ?? END_INTENT_IDLE_MS
  let endCallBounced = false
  let hangupRequested = false
  let endIntentSeen = false
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  return {
    onEndCall: (functionCallId?: string, rawArguments?: string) => {
      if (!endIntentSeen) {
        endIntentSeen = true
        // From here the idle watchdog governs the quiet line; a server nudge
        // would keep resetting it and hold the call open forever.
        ws.send(nudgeUpdate())
      }

      const reason = parseEndReason(rawArguments)

      // The bounce guards against abandoning an undelivered objective, which
      // only "delivered" can be wrong about. Bouncing a refusal spends another
      // spoken turn on someone who just asked to be left alone.
      if (endCallBounced || !functionCallId || reason !== 'delivered') {
        hangupRequested = true
        log(`end_call accepted (${reason}), hanging up after the response ends`)

        return
      }

      endCallBounced = true
      log('end_call bounced: asked the model to confirm full delivery')
      bounceEndCall(ws, functionCallId)
    },
    onAskSupervisor: (functionCallId?: string, rawArguments?: string) => {
      if (!functionCallId) {
        return
      }

      log('ask_supervisor forwarded to the supervisor')

      // The idle nudge would re-engage the model into improvising through
      // the wait; pause it — the hold-on announcement already covers the
      // silence, and the person speaking still gets normal responses.
      if (!endIntentSeen) {
        ws.send(nudgeUpdate())
      }

      void resolveSupervisorReply(rawArguments, options.resolveSupervisor).then(
        reply =>
          sendSupervisorReply(ws, functionCallId, reply, {
            log,
            restoreNudge: !endIntentSeen
          })
      )
    },
    onActivity: () => clearTimeout(idleTimer),
    onResponseDone: () => {
      if (hangupRequested) {
        hangupRequested = false
        clearTimeout(idleTimer)
        ws.send(turnDetectionOffUpdate())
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

// Snapshot writes behind a single-flight latch: entries arrive at speech
// pace, so at most one write waits while another is in flight. Callers gate on
// handleRealtimeMessage reporting a change — a revised last entry leaves the
// length untouched, so length cannot detect one.
export function createTranscriptPersister(
  callId: string,
  transcript: TranscriptEntry[]
) {
  let inFlight = false
  let queued = false

  const write = (): Promise<void> => {
    if (inFlight) {
      queued = true

      return Promise.resolve()
    }

    inFlight = true

    const snapshot = [...transcript]

    // scrubbedAt guard: a write still queued when the caller erases the call
    // would otherwise resurrect the transcript GDPR deletion just removed.
    return db
      .update(calls)
      .set({ transcript: snapshot })
      .where(and(eq(calls.id, callId), isNull(calls.scrubbedAt)))
      .then(
        () => {},
        () => {}
      )
      .finally(() => {
        inFlight = false

        if (queued) {
          queued = false
          write()
        }
      })
  }

  return write
}

function releaseSessionMemory(callId: string) {
  setTimeout(() => {
    transcriptsByCallId.delete(callId)

    for (const [sid, id] of callIdBySid) {
      if (id === callId) {
        callIdBySid.delete(sid)
      }
    }
  }, MEMORY_RETENTION_MS)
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
  const hooks = createSessionHooks(ws, () => void hangup(xaiCallId), log, {
    resolveSupervisor: question => askSupervisor(callId, question)
  })
  const persistTranscript = createTranscriptPersister(callId, transcript)

  ws.addEventListener('message', event => {
    if (handleRealtimeMessage(event.data, transcript, log, hooks)) {
      persistTranscript()
    }
  })

  ws.addEventListener('close', event => {
    log(`websocket closed code=${event.code} reason=${event.reason}`)
    clearTimeout(capTimer)
    hooks.dispose()
    releaseSessionMemory(callId)
  })
  ws.addEventListener('error', () => {
    console.error(`xai call ${callId} websocket error`)
    clearTimeout(capTimer)
  })

  return callId
}

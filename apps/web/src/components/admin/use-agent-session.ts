'use client'

import { useEffect, useRef, useState } from 'react'

import { API_BASE_URL } from '@/lib/site'

const WS_URL = `${API_BASE_URL.replace(/^http/, 'ws')}/api/v1/agent-test/ws`
const SAMPLE_RATE = 24000
const FLUSH_SAMPLES = 2400 // ~100ms per outbound audio message

const captureWorklet = `
class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('capture', CaptureProcessor)
`

export type Phase = 'idle' | 'connecting' | 'live' | 'ended'

export interface Turn {
  role: 'user' | 'agent'
  text: string
  done: boolean
  itemId?: string
}

export interface StartForm {
  objective: string
  context: string
  language: string
  maxMinutes: number
}

interface Refs {
  ws: WebSocket | null
  mic: MediaStream | null
  captureCtx: AudioContext | null
  playbackCtx: AudioContext | null
  nextPlay: number
  muted: boolean
  endRequested: boolean
  acc: { buf: Float32Array; len: number }
}

interface Setters {
  setPhase: (p: Phase) => void
  setTranscript: (fn: (prev: Turn[]) => Turn[]) => void
  setEndRequested: (v: boolean) => void
  setError: (v: string | null) => void
  setQuestion: (v: string | null) => void
}

function initialRefs(): Refs {
  return {
    ws: null,
    mic: null,
    captureCtx: null,
    playbackCtx: null,
    nextPlay: 0,
    muted: false,
    endRequested: false,
    acc: { buf: new Float32Array(FLUSH_SAMPLES), len: 0 }
  }
}

function floatToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length)

  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]))

    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }

  const bytes = new Uint8Array(int16.buffer)
  let bin = ''

  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }

  return btoa(bin)
}

function base64ToFloat32(b64: string): Float32Array<ArrayBuffer> {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)

  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i)
  }

  const int16 = new Int16Array(bytes.buffer)
  const float32 = new Float32Array(int16.length)

  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768
  }

  return float32
}

function cleanup(refs: Refs) {
  refs.ws?.close()
  refs.ws = null
  refs.mic?.getTracks().forEach(track => track.stop())
  refs.mic = null
  refs.captureCtx?.close().catch(() => {})
  refs.captureCtx = null
  refs.playbackCtx?.close().catch(() => {})
  refs.playbackCtx = null
  refs.nextPlay = 0
  refs.endRequested = false
  refs.acc = { buf: new Float32Array(FLUSH_SAMPLES), len: 0 }
}

function pushTranscript(setTranscript: Setters['setTranscript'], turn: Turn) {
  setTranscript(prev => {
    const last = prev[prev.length - 1]

    // Revisions of one utterance share an item id and carry the full text
    // each time, so the newest replaces the line rather than adding one.
    if (last && turn.itemId && last.itemId === turn.itemId) {
      return [...prev.slice(0, -1), turn]
    }

    if (last && last.role === turn.role && !last.done) {
      const text = turn.done ? turn.text || last.text : last.text + turn.text

      return [...prev.slice(0, -1), { ...turn, text }]
    }

    return [...prev, turn]
  })
}

function playChunk(refs: Refs, b64: string) {
  const ctx = refs.playbackCtx

  if (!ctx) {
    return
  }

  const float32 = base64ToFloat32(b64)
  const buffer = ctx.createBuffer(1, float32.length, SAMPLE_RATE)

  buffer.copyToChannel(float32, 0)

  const source = ctx.createBufferSource()

  source.buffer = buffer
  source.connect(ctx.destination)

  const startAt = Math.max(ctx.currentTime, refs.nextPlay)

  source.start(startAt)
  refs.nextPlay = startAt + buffer.duration
}

async function startCapture(refs: Refs) {
  if (refs.captureCtx || !refs.mic) {
    return
  }

  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })

  refs.captureCtx = ctx
  await ctx.audioWorklet.addModule(
    URL.createObjectURL(
      new Blob([captureWorklet], { type: 'application/javascript' })
    )
  )

  const source = ctx.createMediaStreamSource(refs.mic)
  const node = new AudioWorkletNode(ctx, 'capture')

  node.port.onmessage = event =>
    onCaptureFrame(refs, event.data as Float32Array)
  source.connect(node)
}

function onCaptureFrame(refs: Refs, frame: Float32Array) {
  const acc = refs.acc

  for (let i = 0; i < frame.length; i++) {
    acc.buf[acc.len++] = frame[i]

    if (acc.len < FLUSH_SAMPLES) {
      continue
    }

    if (
      !refs.muted &&
      !refs.endRequested &&
      refs.ws?.readyState === WebSocket.OPEN
    ) {
      refs.ws.send(
        JSON.stringify({ type: 'audio', data: floatToBase64(acc.buf) })
      )
    }

    acc.len = 0
  }
}

function toTurn(msg: Record<string, unknown>): Turn {
  return {
    role: msg.role as 'user' | 'agent',
    text: String(msg.text ?? msg.delta ?? ''),
    done: Boolean(msg.done),
    itemId: typeof msg.itemId === 'string' ? msg.itemId : undefined
  }
}

function handleServerMessage(refs: Refs, setters: Setters, raw: string) {
  let msg: Record<string, unknown>

  try {
    msg = JSON.parse(raw)
  } catch {
    return
  }

  if (msg.type === 'ready') {
    setters.setPhase('live')
    void startCapture(refs)
  } else if (msg.type === 'audio') {
    playChunk(refs, String(msg.data))
  } else if (msg.type === 'transcript') {
    pushTranscript(setters.setTranscript, toTurn(msg))
  } else if (msg.type === 'end_call') {
    setters.setEndRequested(true)
    refs.endRequested = true
  } else if (msg.type === 'question') {
    setters.setQuestion(String(msg.text ?? ''))
  } else if (msg.type === 'ended') {
    setters.setPhase('ended')
    setters.setQuestion(null)
    // Chunks are scheduled ahead on the playback clock, so a closed socket
    // alone leaves queued speech playing. On a real call the hangup cuts the
    // line; closing the context here is what makes the console match.
    cleanup(refs)
  } else if (msg.type === 'error') {
    setters.setError(String(msg.message))
  }
}

async function startSession(refs: Refs, setters: Setters, form: StartForm) {
  setters.setError(null)
  setters.setTranscript(() => [])
  setters.setEndRequested(false)
  setters.setQuestion(null)
  setters.setPhase('connecting')

  try {
    refs.mic = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    })
  } catch {
    setters.setError('Microphone access denied.')
    setters.setPhase('idle')

    return
  }

  refs.playbackCtx = new AudioContext({ sampleRate: SAMPLE_RATE })

  const ws = new WebSocket(WS_URL)

  refs.ws = ws
  ws.onopen = () =>
    ws.send(
      JSON.stringify({
        type: 'start',
        objective: form.objective,
        context: form.context || undefined,
        language: form.language,
        maxDurationMinutes: form.maxMinutes
      })
    )
  ws.onmessage = event => handleServerMessage(refs, setters, String(event.data))
  ws.onerror = () => setters.setError('Connection error.')
  ws.onclose = () => setters.setPhase('ended')
}

export function useAgentSession() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [transcript, setTranscript] = useState<Turn[]>([])
  const [endRequested, setEndRequested] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [question, setQuestion] = useState<string | null>(null)
  const [muted, setMutedState] = useState(false)
  const refs = useRef<Refs>(initialRefs())

  const setters: Setters = {
    setPhase,
    setTranscript,
    setEndRequested,
    setError,
    setQuestion
  }

  useEffect(() => () => cleanup(refs.current), [])

  return {
    phase,
    transcript,
    endRequested,
    error,
    question,
    muted,
    start: (form: StartForm) => startSession(refs.current, setters, form),
    answer: (text: string) => {
      refs.current.ws?.send(JSON.stringify({ type: 'answer', text }))
      setQuestion(null)
    },
    hangup: () => {
      refs.current.ws?.send(JSON.stringify({ type: 'hangup' }))
      setPhase('ended')
    },
    reset: () => {
      cleanup(refs.current)
      setPhase('idle')
      setEndRequested(false)
      setMutedState(false)
      setError(null)
      setQuestion(null)
    },
    setMuted: (value: boolean) => {
      refs.current.muted = value
      setMutedState(value)
    }
  }
}

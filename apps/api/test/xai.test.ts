import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'bun:test'

import type { StartCallInput } from '@/modules/calls/provider'
import {
  buildAgentInstructions,
  buildFirstMessage
} from '@/modules/calls/prompt'
import {
  extractDialmdCallId,
  verifyXaiSignature
} from '@/modules/calls/xai-webhook'
import { ProviderRegistry } from '@/modules/calls/registry'
import { ElevenLabsProvider } from '@/providers/elevenlabs'
import type { XaiConfig } from '@/providers/xai'
import { buildDialTwiml, mapTwilioStatus, XaiProvider } from '@/providers/xai'
import {
  buildSessionSetup,
  createSessionHooks,
  handleRealtimeMessage,
  isAskSupervisorInvocation,
  isEndCallInvocation
} from '@/providers/xai-session'

type TranscriptEntry = {
  role: 'user' | 'agent'
  message: string
  itemId?: string
}

const noopHooks = {
  onEndCall: () => {},
  onAskSupervisor: () => {},
  onActivity: () => {},
  onResponseDone: () => {}
}

const xaiConfig: XaiConfig = {
  apiKey: 'xai-key',
  sipNumber: '+15550001111',
  twilio: {
    accountSid: 'AC123',
    authToken: 'token',
    fromNumbers: { us: '+15550002222' }
  }
}

describe('mapTwilioStatus', () => {
  it('maps completed to done with the duration', () => {
    expect(mapTwilioStatus('completed', 95)).toEqual({
      state: 'done',
      answered: true,
      durationSecs: 95,
      transcript: undefined
    })
  })

  it('maps terminal failures to failed', () => {
    for (const status of ['busy', 'failed', 'no-answer', 'canceled']) {
      expect(mapTwilioStatus(status).state).toBe('failed')
    }
  })

  it('maps in-progress to answered and ringing to not answered', () => {
    expect(mapTwilioStatus('in-progress')).toEqual({
      state: 'in_progress',
      answered: true
    })
    expect(mapTwilioStatus('ringing')).toEqual({
      state: 'in_progress',
      answered: false
    })
    expect(mapTwilioStatus('queued').answered).toBe(false)
  })
})

describe('buildFirstMessage', () => {
  it('greets in the requested language for each supported greeting', () => {
    expect(buildFirstMessage('fr-FR')).toContain('assistante')
    expect(buildFirstMessage('de-DE')).toContain('KI-Assistentin')
    expect(buildFirstMessage('it-IT')).toContain('intelligenza artificiale')
    expect(buildFirstMessage('pt-BR')).toContain('inteligência artificial')
  })

  it('falls back to the English greeting for languages without one', () => {
    expect(buildFirstMessage('ja')).toBe(buildFirstMessage('en'))
    expect(buildFirstMessage('ja')).toContain('AI assistant')
  })
})

describe('XaiProvider capabilities', () => {
  it('advertises the xAI-supported languages so agents can request them', () => {
    const provider = new XaiProvider(xaiConfig)

    for (const lang of [
      'en',
      'es',
      'pt',
      'fr',
      'de',
      'it',
      'ru',
      'ar',
      'ja',
      'ko',
      'vi',
      'zh'
    ]) {
      expect(provider.capabilities.languages).toContain(lang)
    }
  })

  it('is routable for a language only xAI covers', () => {
    const registry = new ProviderRegistry()

    registry.register(new XaiProvider(xaiConfig))

    expect(registry.pick('ja', 'us')?.id).toBe('xai')
  })

  it('routes keypad-expecting calls to a dtmf-capable provider despite cost', () => {
    const registry = new ProviderRegistry()

    registry.register(new XaiProvider(xaiConfig))
    registry.register(
      new ElevenLabsProvider({
        apiKey: 'el-key',
        agentId: 'agent_1',
        phoneNumberIds: { us: 'pn_1' }
      })
    )

    expect(registry.pick('pt', 'us')?.id).toBe('xai')
    expect(registry.pick('pt', 'us', { dtmf: true })?.id).toBe('elevenlabs')
    expect(registry.pick('ja', 'us', { dtmf: true })).toBeNull()
  })
})

describe('XaiProvider.startCall duration cap', () => {
  const captureTwilioBody = async (maxDurationMinutes: number) => {
    const originalFetch = globalThis.fetch
    let captured: URLSearchParams | null = null

    globalThis.fetch = ((_url: string, init: { body: URLSearchParams }) => {
      captured = init.body

      return Promise.resolve(
        new Response(JSON.stringify({ sid: 'CA123' }), { status: 200 })
      )
    }) as unknown as typeof fetch

    try {
      await new XaiProvider(xaiConfig).startCall({
        callId: 'call_cap',
        toNumber: '+15551230000',
        region: 'us',
        objective: 'Book a table',
        language: 'en',
        maxDurationMinutes
      })
    } finally {
      globalThis.fetch = originalFetch
    }

    return captured as unknown as URLSearchParams
  }

  it('sends TimeLimit so the carrier enforces the cap across a redeploy', async () => {
    const body = await captureTwilioBody(5)

    expect(body.get('TimeLimit')).toBe('300')
    expect(body.get('To')).toBe('+15551230000')
  })

  it('rounds a fractional cap up to whole seconds', async () => {
    expect((await captureTwilioBody(0.5)).get('TimeLimit')).toBe('30')
  })
})

describe('buildDialTwiml', () => {
  it('bridges into the xAI SIP endpoint over TLS with the call id header', () => {
    const twiml = buildDialTwiml(xaiConfig, 'call_abc')

    expect(twiml).toContain(
      'sip:+15550001111@sip.voice.x.ai;transport=tls?x-dialmd-call-id=call_abc'
    )
    expect(twiml).toContain('answerOnBridge="true"')
    expect(twiml).not.toContain('username=')
  })

  it('includes SIP credentials when configured', () => {
    const twiml = buildDialTwiml(
      { ...xaiConfig, sipUsername: 'user', sipPassword: 'pass' },
      'call_abc'
    )

    expect(twiml).toContain('username="user" password="pass"')
  })
})

describe('verifyXaiSignature', () => {
  const sign = (secret: Buffer, id: string, timestamp: string, body: string) =>
    createHmac('sha256', secret)
      .update(`${id}.${timestamp}.${body}`)
      .digest('base64')

  it('accepts a valid signature with a whsec_ secret', () => {
    const raw = Buffer.from('super-secret')
    const secret = `whsec_${raw.toString('base64')}`
    const body = '{"type":"realtime.call.incoming"}'
    const signature = `v1,${sign(raw, 'msg_1', '1700000000', body)}`

    expect(
      verifyXaiSignature(
        secret,
        { id: 'msg_1', timestamp: '1700000000', signature },
        body
      )
    ).toBe(true)
  })

  it('rejects a tampered body and missing headers', () => {
    const raw = Buffer.from('super-secret')
    const secret = `whsec_${raw.toString('base64')}`
    const signature = `v1,${sign(raw, 'msg_1', '1700000000', 'original')}`

    expect(
      verifyXaiSignature(
        secret,
        { id: 'msg_1', timestamp: '1700000000', signature },
        'tampered'
      )
    ).toBe(false)
    expect(verifyXaiSignature(secret, { id: 'msg_1' }, 'original')).toBe(false)
  })
})

const sessionInput: StartCallInput = {
  callId: 'call_1',
  toNumber: '+15551230000',
  region: 'br',
  objective: 'book a table for two',
  language: 'pt-BR',
  maxDurationMinutes: 5
}

describe('buildSessionSetup', () => {
  it('pins the verbatim AI disclosure greeting in the instructions', () => {
    const [session] = buildSessionSetup(sessionInput)

    expect(session.session.instructions).toContain(
      `"${buildFirstMessage('pt-BR')}"`
    )
    expect(session.session.instructions).toContain(
      'a missing detail never delays or blocks the opening'
    )
    expect(session.session.instructions).toContain(
      'never preemptively at the start of the call'
    )
    expect(session.session.instructions).toContain(
      'includes the hold-on request'
    )
    expect(session.session.instructions).toContain(
      'do not repeat the announcement'
    )
  })

  it('runs exactly the shared instruction set every provider gets', () => {
    const [session] = buildSessionSetup(sessionInput)

    expect(session.session.instructions).toBe(
      buildAgentInstructions(sessionInput)
    )
  })

  it('sends session.update then response.create so the agent speaks first', () => {
    expect(
      buildSessionSetup(sessionInput).map(message => message.type)
    ).toEqual(['session.update', 'response.create'])
  })

  it('configures server_vad with a silence nudge and the primary-subtag language hint', () => {
    const [session] = buildSessionSetup(sessionInput)

    expect(session.session.turn_detection).toEqual({
      type: 'server_vad',
      idle_timeout_ms: 5000
    })
    expect(session.session.audio.input.transcription.language_hint).toBe('pt')
  })
})

describe('buildSessionSetup tools and tone', () => {
  it('declares the end_call tool and instructs the goodbye-then-hangup order', () => {
    const [session] = buildSessionSetup(sessionInput)

    expect(session.session.tools).toHaveLength(2)
    expect(session.session.tools[0].name).toBe('end_call')
    expect(session.session.tools[0].parameters.required).toEqual(['reason'])
    expect(
      session.session.tools[0].parameters.properties.reason.description
    ).toContain('declined')
    expect(session.session.instructions).toContain(
      'Never call end_call before the objective is fully delivered'
    )
  })

  it('declares ask_supervisor with a required question and hold-on guidance', () => {
    const [session] = buildSessionSetup(sessionInput)
    const tool = session.session.tools.find(t => t.name === 'ask_supervisor')

    expect(tool?.parameters.required).toEqual(['question'])
    expect(tool?.parameters.properties.question.type).toBe('string')
    expect(tool?.description).toContain('hold on a moment')
    expect(tool?.description).toContain('Bundle every missing detail')
    expect(tool?.description).toContain('arrives silently')
    expect(session.session.instructions).toContain('ask_supervisor')
    expect(session.session.instructions).toContain(
      'Never ask the person you called for it'
    )
  })

  it('keeps the conversational pacing and feminine voice rules', () => {
    const [session] = buildSessionSetup(sessionInput)

    expect(session.session.instructions).toContain(
      'Personal or conversational calls'
    )
    expect(session.session.instructions).toContain('in the feminine')
  })
})

const TIMINGS = { drainMs: 40, idleMs: 120 }

const setupHooks = () => {
  const sent: string[] = []
  let hangups = 0
  const hooks = createSessionHooks(
    { send: data => sent.push(data) },
    () => hangups++,
    () => {},
    TIMINGS
  )

  return { sent, hooks, hangups: () => hangups }
}

describe('createSessionHooks end_call', () => {
  it('bounces the first end_call with a delivery check, accepts the second exactly once', async () => {
    const { sent, hooks, hangups } = setupHooks()

    hooks.onEndCall('fc_1')

    expect(sent).toHaveLength(3)
    expect(JSON.parse(sent[0])).toEqual({
      type: 'session.update',
      session: { turn_detection: { type: 'server_vad' } }
    })

    const rejection = JSON.parse(sent[1])

    expect(rejection.type).toBe('conversation.item.create')
    expect(rejection.item.type).toBe('function_call_output')
    expect(rejection.item.call_id).toBe('fc_1')
    expect(rejection.item.output).toContain('NOT HUNG UP')
    expect(rejection.item.output).toContain('WITHOUT speaking')
    expect(JSON.parse(sent[2])).toEqual({ type: 'response.create' })

    hooks.onResponseDone()
    hooks.onEndCall('fc_2')

    expect(sent).toHaveLength(3)
    expect(hangups()).toBe(0)

    hooks.onResponseDone()
    await Bun.sleep(TIMINGS.drainMs + TIMINGS.idleMs + 80)

    expect(hangups()).toBe(1)
  })

  it('hangs up after the idle window when the second end_call never comes', async () => {
    const { hooks, hangups } = setupHooks()

    hooks.onEndCall('fc_1')
    hooks.onResponseDone()
    hooks.onActivity()
    hooks.onResponseDone()
    await Bun.sleep(60)

    expect(hangups()).toBe(0)

    await Bun.sleep(140)

    expect(hangups()).toBe(1)
  })

  it('keeps the call alive while the conversation continues', async () => {
    const { hooks, hangups } = setupHooks()

    hooks.onEndCall('fc_1')
    hooks.onResponseDone()
    await Bun.sleep(60)
    hooks.onActivity()
    await Bun.sleep(140)

    expect(hangups()).toBe(0)
  })

  it('never schedules a hangup before any end_call', async () => {
    const { hooks, hangups } = setupHooks()

    hooks.onResponseDone()
    await Bun.sleep(200)

    expect(hangups()).toBe(0)
  })
})

describe('createSessionHooks end_call reason', () => {
  it('obeys a declined end_call immediately instead of bouncing it', async () => {
    const { sent, hooks, hangups } = setupHooks()

    hooks.onEndCall('fc_1', '{"reason":"declined"}')

    expect(sent.map(s => JSON.parse(s).type)).not.toContain(
      'conversation.item.create'
    )

    hooks.onResponseDone()
    await Bun.sleep(TIMINGS.drainMs + 40)

    expect(hangups()).toBe(1)
  })

  it('obeys an impossible end_call immediately too', async () => {
    const { sent, hooks, hangups } = setupHooks()

    hooks.onEndCall('fc_1', '{"reason":"impossible"}')

    expect(sent.map(s => JSON.parse(s).type)).not.toContain(
      'conversation.item.create'
    )

    hooks.onResponseDone()
    await Bun.sleep(TIMINGS.drainMs + 40)

    expect(hangups()).toBe(1)
  })

  it('still bounces a delivered end_call', () => {
    const { sent, hooks } = setupHooks()

    hooks.onEndCall('fc_1', '{"reason":"delivered"}')

    expect(JSON.parse(sent[1]).item.output).toContain('NOT HUNG UP')
  })

  it('bounces rather than abandons when the reason is missing or malformed', () => {
    for (const args of [undefined, '', 'not json', '{"reason":"whatever"}']) {
      const { sent, hooks } = setupHooks()

      hooks.onEndCall('fc_1', args)

      expect(JSON.parse(sent[1]).item.output).toContain('NOT HUNG UP')
    }
  })

  it('silences turn detection for the drain so no new response can start', async () => {
    const { sent, hooks } = setupHooks()

    hooks.onEndCall('fc_1', '{"reason":"declined"}')
    hooks.onResponseDone()

    expect(JSON.parse(sent[sent.length - 1])).toEqual({
      type: 'session.update',
      session: { turn_detection: null }
    })

    await Bun.sleep(TIMINGS.drainMs + 40)
  })
})

describe('createSessionHooks ask_supervisor', () => {
  it('answers ask_supervisor with the resolved reply then drives a response', async () => {
    const sent: string[] = []
    const hooks = createSessionHooks(
      { send: data => sent.push(data) },
      () => {},
      () => {},
      {
        ...TIMINGS,
        resolveSupervisor: async () => 'Table for two, name Henrique'
      }
    )

    hooks.onAskSupervisor('fc_9', '{"question":"under which name?"}')
    await Bun.sleep(0)

    expect(sent).toHaveLength(4)
    expect(JSON.parse(sent[0])).toEqual({
      type: 'session.update',
      session: { turn_detection: { type: 'server_vad' } }
    })

    const output = JSON.parse(sent[1])

    expect(output.type).toBe('conversation.item.create')
    expect(output.item.type).toBe('function_call_output')
    expect(output.item.call_id).toBe('fc_9')
    expect(output.item.output).toContain('Table for two, name Henrique')
    expect(output.item.output).toContain(
      'call ask_supervisor again instead of asking the person'
    )
    expect(JSON.parse(sent[2])).toEqual({ type: 'response.create' })
    expect(JSON.parse(sent[3])).toEqual({
      type: 'session.update',
      session: {
        turn_detection: { type: 'server_vad', idle_timeout_ms: 5000 }
      }
    })
  })

  it('falls back when the resolver is missing, rejects, or gets no question', async () => {
    const { sent, hooks } = setupHooks()

    hooks.onAskSupervisor('fc_9', '{"question":"q"}')
    await Bun.sleep(0)

    expect(JSON.parse(sent[1]).item.output).toContain('did not reply in time')

    const rejected: string[] = []
    const rejectingHooks = createSessionHooks(
      { send: data => rejected.push(data) },
      () => {},
      () => {},
      { resolveSupervisor: () => Promise.reject(new Error('boom')) }
    )

    rejectingHooks.onAskSupervisor('fc_10', '{"question":"q"}')
    await Bun.sleep(0)

    expect(JSON.parse(rejected[1]).item.output).toContain(
      'did not reply in time'
    )

    const malformed: string[] = []
    const malformedHooks = createSessionHooks(
      { send: data => malformed.push(data) },
      () => {},
      () => {},
      { resolveSupervisor: async () => 'never used' }
    )

    malformedHooks.onAskSupervisor('fc_11', 'not json')
    await Bun.sleep(0)

    expect(JSON.parse(malformed[1]).item.output).toContain(
      'did not reply in time'
    )
  })
})

describe('handleRealtimeMessage', () => {
  it('routes ask_supervisor invocations with their raw arguments to the hook', () => {
    const received: [string?, string?][] = []
    const transcript: { role: 'user' | 'agent'; message: string }[] = []

    handleRealtimeMessage(
      JSON.stringify({
        type: 'response.function_call_arguments.done',
        name: 'ask_supervisor',
        call_id: 'fc_1',
        arguments: '{"question":"which name?"}'
      }),
      transcript,
      () => {},
      {
        onEndCall: () => {},
        onAskSupervisor: (id, args) => received.push([id, args]),
        onActivity: () => {},
        onResponseDone: () => {}
      }
    )

    expect(received).toEqual([['fc_1', '{"question":"which name?"}']])
    expect(transcript).toHaveLength(0)
  })

  it('routes end_call invocations with their raw arguments to the hook', () => {
    const received: [string?, string?][] = []

    handleRealtimeMessage(
      JSON.stringify({
        type: 'response.function_call_arguments.done',
        name: 'end_call',
        call_id: 'fc_9',
        arguments: '{"reason":"declined"}'
      }),
      [],
      () => {},
      {
        onEndCall: (id, args) => received.push([id, args]),
        onAskSupervisor: () => {},
        onActivity: () => {},
        onResponseDone: () => {}
      }
    )

    expect(received).toEqual([['fc_9', '{"reason":"declined"}']])
  })
})

const feedTranscript = (
  transcript: TranscriptEntry[],
  transcriptText: string,
  itemId?: string,
  type = 'conversation.item.input_audio_transcription.completed'
) =>
  handleRealtimeMessage(
    JSON.stringify({ type, item_id: itemId, transcript: transcriptText }),
    transcript,
    () => {},
    noopHooks
  )

describe('handleRealtimeMessage transcript dedup', () => {
  it('collapses repeated completions of one utterance into a single entry', () => {
    const transcript: TranscriptEntry[] = []
    const changed = [
      'Eu quero',
      'Eu quero uma história',
      'Eu quero uma história sobre Poá.'
    ].map(text => feedTranscript(transcript, text, 'item_1'))

    expect(changed).toEqual([true, true, true])
    expect(transcript).toEqual([
      {
        role: 'user',
        message: 'Eu quero uma história sobre Poá.',
        itemId: 'item_1'
      }
    ])
  })

  it('reports no change when a completion repeats the stored text verbatim', () => {
    const transcript: TranscriptEntry[] = []

    feedTranscript(transcript, 'sim', 'item_1')

    expect(feedTranscript(transcript, 'sim', 'item_1')).toBe(false)
    expect(transcript).toHaveLength(1)
  })

  it('keeps separate items as separate turns', () => {
    const transcript: TranscriptEntry[] = []

    feedTranscript(transcript, 'sim', 'item_1')
    feedTranscript(transcript, 'sim', 'item_2')

    expect(transcript).toHaveLength(2)
  })

  it('appends when the provider sends no item id to key on', () => {
    const transcript: TranscriptEntry[] = []

    feedTranscript(transcript, 'sim')
    feedTranscript(transcript, 'sim')

    expect(transcript).toHaveLength(2)
  })

  it('ignores partial revisions that are not completions', () => {
    const transcript: TranscriptEntry[] = []
    const partial = 'conversation.item.input_audio_transcription.updated'

    expect(feedTranscript(transcript, 'Eu quero', 'item_1', partial)).toBe(
      false
    )
    expect(transcript).toHaveLength(0)
  })
})

describe('isEndCallInvocation', () => {
  it('matches only the completed end_call function event', () => {
    expect(
      isEndCallInvocation({
        type: 'response.function_call_arguments.done',
        name: 'end_call'
      })
    ).toBe(true)
    expect(
      isEndCallInvocation({
        type: 'response.function_call_arguments.done',
        name: 'ask_supervisor'
      })
    ).toBe(false)
    expect(
      isEndCallInvocation({ type: 'response.done', name: 'end_call' })
    ).toBe(false)
    expect(isEndCallInvocation({})).toBe(false)
  })
})

describe('isAskSupervisorInvocation', () => {
  it('matches only the completed ask_supervisor function event', () => {
    expect(
      isAskSupervisorInvocation({
        type: 'response.function_call_arguments.done',
        name: 'ask_supervisor'
      })
    ).toBe(true)
    expect(
      isAskSupervisorInvocation({
        type: 'response.function_call_arguments.done',
        name: 'end_call'
      })
    ).toBe(false)
    expect(
      isAskSupervisorInvocation({
        type: 'response.done',
        name: 'ask_supervisor'
      })
    ).toBe(false)
    expect(isAskSupervisorInvocation({})).toBe(false)
  })
})

describe('extractDialmdCallId', () => {
  it('reads the header from array and object shapes, case-insensitively', () => {
    expect(
      extractDialmdCallId([{ name: 'X-Dialmd-Call-Id', value: 'call_1' }])
    ).toBe('call_1')
    expect(extractDialmdCallId({ 'X-DIALMD-CALL-ID': 'call_2' })).toBe('call_2')
    expect(extractDialmdCallId({ From: '+1555' })).toBeNull()
    expect(extractDialmdCallId(undefined)).toBeNull()
  })
})

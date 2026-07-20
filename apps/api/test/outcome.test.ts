import { afterEach, describe, expect, it } from 'bun:test'

import {
  buildSummaryMessages,
  gradeCall,
  parseOutcome,
  summarizeCall,
  toTranscriptTurns
} from '@/modules/calls/outcome'

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

const completion = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200
  })

const options = { apiKey: 'xai-key', model: 'grok-test' }

const stubFetch = (
  impl: (url: string, init: RequestInit) => Promise<Response>
) => {
  globalThis.fetch = impl as unknown as typeof fetch
}

const hangUntilAborted = (_url: string, init: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
  })

describe('buildSummaryMessages', () => {
  it('renders the objective, optional context and transcript as chat messages', () => {
    const [system, user] = buildSummaryMessages({
      objective: 'Book a table',
      context: 'Quiet corner preferred',
      transcript: [
        { role: 'agent', message: 'Olá!' },
        { role: 'user', message: 'Pois não?' }
      ]
    })

    expect(system.role).toBe('system')
    expect(system.content).toContain('objective_met')
    expect(user.content).toContain('Objective: Book a table')
    expect(user.content).toContain('Context: Quiet corner preferred')
    expect(user.content).toContain('agent: Olá!')
    expect(user.content).toContain('user: Pois não?')
  })

  it('omits the context line when there is none', () => {
    const [, user] = buildSummaryMessages({
      objective: 'Book a table',
      transcript: []
    })

    expect(user.content).not.toContain('Context:')
  })
})

describe('parseOutcome', () => {
  it('accepts a complete outcome and fills defaults for loose fields', () => {
    expect(
      parseOutcome(
        '{"objective_met":true,"summary":"Reserved","details":"8pm, Henrique","follow_ups":["arrive 10 min early"]}'
      )
    ).toEqual({
      objective_met: true,
      summary: 'Reserved',
      details: '8pm, Henrique',
      follow_ups: ['arrive 10 min early'],
      do_not_call_requested: false
    })
    expect(
      parseOutcome('{"objective_met":false,"summary":"No answer"}')
    ).toEqual({
      objective_met: false,
      summary: 'No answer',
      details: '',
      follow_ups: [],
      do_not_call_requested: false
    })
  })

  it('reads an explicit do-not-call request', () => {
    expect(
      parseOutcome(
        '{"objective_met":false,"summary":"Asked not to be called","do_not_call_requested":true}'
      )?.do_not_call_requested
    ).toBe(true)
  })

  // A truthy-but-not-true value must not suppress a number: the grader is the
  // only signal here and an accidental suppression is not self-serviceable.
  it('only treats a literal true as a do-not-call request', () => {
    expect(
      parseOutcome(
        '{"objective_met":false,"summary":"s","do_not_call_requested":"yes"}'
      )?.do_not_call_requested
    ).toBe(false)
    expect(
      parseOutcome(
        '{"objective_met":false,"summary":"s","do_not_call_requested":1}'
      )?.do_not_call_requested
    ).toBe(false)
  })

  it('drops non-string entries from follow_ups instead of trusting them', () => {
    expect(
      parseOutcome(
        '{"objective_met":true,"summary":"s","follow_ups":["keep",7,null]}'
      )?.follow_ups
    ).toEqual(['keep'])
  })

  it('rejects malformed or incomplete payloads', () => {
    expect(parseOutcome('not json')).toBeNull()
    expect(parseOutcome('{"summary":"missing verdict"}')).toBeNull()
    expect(parseOutcome('{"objective_met":"yes","summary":"s"}')).toBeNull()
  })
})

describe('toTranscriptTurns', () => {
  it('keeps role/message pairs and ignores provider-specific extras', () => {
    expect(
      toTranscriptTurns([
        { role: 'agent', message: 'Olá', time_in_call_secs: 2 },
        { role: 'user', message: 'Oi' }
      ])
    ).toEqual([
      { role: 'agent', message: 'Olá' },
      { role: 'user', message: 'Oi' }
    ])
  })

  it('discards entries that are not shaped like a turn', () => {
    expect(
      toTranscriptTurns([
        { role: 'agent' },
        { message: 'orphan' },
        null,
        'string',
        { role: 1, message: 2 }
      ])
    ).toEqual([])
  })

  it('returns an empty list for anything that is not an array', () => {
    expect(toTranscriptTurns(null)).toEqual([])
    expect(toTranscriptTurns({ role: 'agent', message: 'x' })).toEqual([])
    expect(toTranscriptTurns(undefined)).toEqual([])
  })
})

describe('summarizeCall', () => {
  const input = {
    objective: 'Book a table',
    transcript: [{ role: 'agent', message: 'Reservado' }]
  }

  it('returns the parsed outcome from the completion', async () => {
    stubFetch(() =>
      Promise.resolve(
        completion('{"objective_met":true,"summary":"Reservado"}')
      )
    )

    expect(await summarizeCall(input, options)).toEqual({
      objective_met: true,
      summary: 'Reservado',
      details: '',
      follow_ups: [],
      do_not_call_requested: false
    })
  })

  it('sends an abort signal so a hung completion cannot stall settlement', async () => {
    let signal: AbortSignal | undefined

    stubFetch((_url, init) => {
      signal = init.signal as AbortSignal

      return Promise.resolve(completion('{"objective_met":true,"summary":"s"}'))
    })

    await summarizeCall(input, { ...options, timeoutMs: 30 })

    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal?.aborted).toBe(false)

    await Bun.sleep(60)

    expect(signal?.aborted).toBe(true)
  })

  it('returns null when the request times out rather than throwing', async () => {
    stubFetch(hangUntilAborted)

    expect(await summarizeCall(input, { ...options, timeoutMs: 20 })).toBeNull()
  })

  it('returns null on a non-ok response or unparseable content', async () => {
    stubFetch(() => Promise.resolve(new Response('nope', { status: 500 })))

    expect(await summarizeCall(input, options)).toBeNull()

    stubFetch(() => Promise.resolve(completion('not json')))

    expect(await summarizeCall(input, options)).toBeNull()
  })
})

describe('gradeCall', () => {
  // test/setup.ts clears XAI_API_KEY, so config carries no key here.
  it('skips grading — without hitting the network — when unconfigured', async () => {
    stubFetch(() => {
      throw new Error('grading must not call out without an API key')
    })

    expect(
      await gradeCall({
        objective: 'Book a table',
        context: null,
        transcript: [{ role: 'agent', message: 'Reservado' }]
      })
    ).toBeNull()
  })

  it('skips grading when the call has no usable transcript', async () => {
    stubFetch(() => {
      throw new Error('grading must not call out without a transcript')
    })

    expect(
      await gradeCall({ objective: 'Book a table', transcript: [] })
    ).toBeNull()
    expect(
      await gradeCall({ objective: 'Book a table', transcript: null })
    ).toBeNull()
  })
})

import { describe, expect, it } from 'bun:test'

import { normalizeAnalysis } from '@/providers/elevenlabs'
import { buildSummaryMessages, parseOutcome } from '@/providers/xai-summary'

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
      follow_ups: ['arrive 10 min early']
    })
    expect(
      parseOutcome('{"objective_met":false,"summary":"No answer"}')
    ).toEqual({
      objective_met: false,
      summary: 'No answer',
      details: '',
      follow_ups: []
    })
  })

  it('rejects malformed or incomplete payloads', () => {
    expect(parseOutcome('not json')).toBeNull()
    expect(parseOutcome('{"summary":"missing verdict"}')).toBeNull()
    expect(parseOutcome('{"objective_met":"yes","summary":"s"}')).toBeNull()
  })
})

describe('normalizeAnalysis', () => {
  it('maps the ElevenLabs analysis blob to the canonical outcome', () => {
    expect(
      normalizeAnalysis({
        call_successful: 'success',
        transcript_summary: 'Table booked'
      })
    ).toEqual({
      objective_met: true,
      summary: 'Table booked',
      details: '',
      follow_ups: []
    })
    expect(normalizeAnalysis({ call_successful: 'failure' })).toEqual({
      objective_met: false,
      summary: '',
      details: '',
      follow_ups: []
    })
  })

  it('returns null for non-object payloads', () => {
    expect(normalizeAnalysis(null)).toBeNull()
    expect(normalizeAnalysis('success')).toBeNull()
    expect(normalizeAnalysis(undefined)).toBeNull()
  })
})

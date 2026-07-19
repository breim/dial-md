import { describe, expect, it } from 'bun:test'

import { toBrowserEvent } from '@/modules/agent-test'
import { handleRealtimeMessage } from '@/providers/xai-session'

interface TranscriptEntry {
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

// The revision sequence xAI emitted for a single spoken sentence in a real
// session: one .updated and one .completed per hypothesis, each carrying the
// whole utterance so far. It rendered as six separate lines in the console.
const UTTERANCE = [
  'Eu quero mais',
  'Eu quero uma histórias',
  'Eu quero uma história sobre',
  'Eu quero uma história sobre a Estância Hidromineral.',
  'Eu quero uma história sobre a Estância Hidromineral de Poá.',
  'Eu quero uma história sobre a Estância Hidromineral de Poá.'
].flatMap(text => [
  { type: 'conversation.item.input_audio_transcription.updated', text },
  { type: 'conversation.item.input_audio_transcription.completed', text }
])

const asEvent = (revision: { type: string; text: string }) => ({
  type: revision.type,
  item_id: 'item_1',
  transcript: revision.text
})

function recordedTranscript(): TranscriptEntry[] {
  const transcript: TranscriptEntry[] = []

  for (const revision of UTTERANCE) {
    handleRealtimeMessage(
      JSON.stringify(asEvent(revision)),
      transcript,
      () => {},
      noopHooks
    )
  }

  return transcript
}

interface FeedLine {
  type: string
  role: string
  text: string
  itemId?: string
  done: boolean
}

function consoleFeed(): FeedLine[] {
  const lines: FeedLine[] = []

  for (const revision of UTTERANCE) {
    const event = toBrowserEvent(asEvent(revision)) as FeedLine | null

    if (!event || event.type !== 'transcript') {
      continue
    }

    const last = lines[lines.length - 1]

    if (last && event.itemId && last.itemId === event.itemId) {
      lines[lines.length - 1] = event
    } else {
      lines.push(event)
    }
  }

  return lines
}

describe('agent test console feed', () => {
  it('collapses one utterance into a single line', () => {
    expect(consoleFeed()).toEqual([
      {
        type: 'transcript',
        role: 'user',
        text: 'Eu quero uma história sobre a Estância Hidromineral de Poá.',
        itemId: 'item_1',
        done: true
      }
    ])
  })

  it('shows exactly what the real call records', () => {
    const shown = consoleFeed().map(line => ({
      role: line.role,
      message: line.text
    }))
    const recorded = recordedTranscript().map(entry => ({
      role: entry.role,
      message: entry.message
    }))

    expect(shown).toEqual(recorded)
  })

  it('drops transcription events that carry no line', () => {
    expect(
      toBrowserEvent({
        type: 'conversation.item.input_audio_transcription.updated',
        item_id: 'item_1',
        transcript: 'Eu quero'
      })
    ).toBeNull()

    expect(
      toBrowserEvent({
        type: 'conversation.item.input_audio_transcription.failed',
        item_id: 'item_1'
      })
    ).toBeNull()
  })

  it('still streams the agent transcript delta for live display', () => {
    expect(
      toBrowserEvent({
        type: 'response.output_audio_transcript.delta',
        delta: 'Olá'
      })
    ).toEqual({ type: 'transcript', role: 'agent', delta: 'Olá' })
  })
})

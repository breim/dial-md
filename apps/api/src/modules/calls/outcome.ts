import { config } from '@/config'
import type { CallOutcome } from '@/modules/calls/provider'

const CHAT_URL = 'https://api.x.ai/v1/chat/completions'

// Grading runs inside the caller's request: a hung completion would stall
// the poll that triggered it and, through the sweep, every call behind it.
const GRADE_TIMEOUT_MS = 15_000

export interface SummaryInput {
  objective: string
  context?: string
  transcript: { role: string; message: string }[]
}

export function buildSummaryMessages(input: SummaryInput) {
  return [
    {
      role: 'system',
      content:
        'You grade a finished phone call made by a voice agent on behalf of ' +
        'a customer. Given the objective and the transcript, return ONLY a ' +
        'JSON object with exactly these fields: {"objective_met": boolean, ' +
        '"summary": string, "details": string, "follow_ups": string[], ' +
        '"do_not_call_requested": boolean}. ' +
        'objective_met is true only if the transcript shows the objective ' +
        'was actually accomplished on this call. summary is one short ' +
        'paragraph stating the result. details captures the specifics ' +
        'agreed on the call (names, dates, times, prices, references), ' +
        'empty string if none. follow_ups lists concrete next actions for ' +
        'the customer, empty array if none. do_not_call_requested is true ' +
        'only when the person asked not to be contacted again — "stop ' +
        'calling me", "take me off your list", "never call here again". ' +
        'Being annoyed, declining the request, hanging up, or refusing to ' +
        'talk to an AI is not the same thing: set it false unless they ' +
        'asked for no future contact. Write in the language of the ' +
        'objective.'
    },
    {
      role: 'user',
      content: [
        `Objective: ${input.objective}`,
        input.context ? `Context: ${input.context}` : null,
        'Transcript:',
        ...input.transcript.map(entry => `${entry.role}: ${entry.message}`)
      ]
        .filter(Boolean)
        .join('\n')
    }
  ]
}

export function parseOutcome(raw: string): CallOutcome | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>

    if (
      typeof parsed.objective_met !== 'boolean' ||
      typeof parsed.summary !== 'string'
    ) {
      return null
    }

    return {
      objective_met: parsed.objective_met,
      summary: parsed.summary,
      details: typeof parsed.details === 'string' ? parsed.details : '',
      follow_ups: Array.isArray(parsed.follow_ups)
        ? parsed.follow_ups.filter(item => typeof item === 'string')
        : [],
      do_not_call_requested: parsed.do_not_call_requested === true
    }
  } catch {
    return null
  }
}

// The transcript column holds whatever the provider stored: xAI writes
// exactly role/message, ElevenLabs wraps them in extra fields.
export function toTranscriptTurns(transcript: unknown) {
  if (!Array.isArray(transcript)) {
    return []
  }

  return transcript.flatMap(entry => {
    const { role, message } = (entry ?? {}) as {
      role?: unknown
      message?: unknown
    }

    return typeof role === 'string' && typeof message === 'string'
      ? [{ role, message }]
      : []
  })
}

export async function summarizeCall(
  input: SummaryInput,
  options: { apiKey: string; model: string; timeoutMs?: number }
): Promise<CallOutcome | null> {
  try {
    const response = await fetch(CHAT_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${options.apiKey}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: options.model,
        messages: buildSummaryMessages(input),
        response_format: { type: 'json_object' },
        temperature: 0
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? GRADE_TIMEOUT_MS)
    })

    if (!response.ok) {
      return null
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const content = data.choices?.[0]?.message?.content

    return content ? parseOutcome(content) : null
  } catch {
    return null
  }
}

// Best-effort by design: a null outcome must never block settlement. Reads
// the persisted row rather than call-time memory so a restart between the
// hangup and settlement still produces an outcome.
export async function gradeCall(call: {
  objective: string
  context?: string | null
  transcript: unknown
}): Promise<CallOutcome | null> {
  const turns = toTranscriptTurns(call.transcript)

  if (!config.xai.apiKey || turns.length === 0) {
    return null
  }

  return summarizeCall(
    {
      objective: call.objective,
      context: call.context ?? undefined,
      transcript: turns
    },
    { apiKey: config.xai.apiKey, model: config.xai.summaryModel }
  )
}

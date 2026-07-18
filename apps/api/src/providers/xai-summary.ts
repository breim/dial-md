import type { CallOutcome } from '@/modules/calls/provider'

const CHAT_URL = 'https://api.x.ai/v1/chat/completions'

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
        '"summary": string, "details": string, "follow_ups": string[]}. ' +
        'objective_met is true only if the transcript shows the objective ' +
        'was actually accomplished on this call. summary is one short ' +
        'paragraph stating the result. details captures the specifics ' +
        'agreed on the call (names, dates, times, prices, references), ' +
        'empty string if none. follow_ups lists concrete next actions for ' +
        'the customer, empty array if none. Write in the language of the ' +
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
        : []
    }
  } catch {
    return null
  }
}

// Best-effort by design: a null outcome must never block settlement.
export async function summarizeCall(
  input: SummaryInput,
  options: { apiKey: string; model: string }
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
      })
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

import { CallService } from '@/modules/calls/service'

export const ANSWER_TIMEOUT_MS = 20_000

export const NO_ANSWER_FALLBACK =
  'The supervisor did not reply in time. Do not commit to the pending ' +
  'proposal and do not repeat requests the person has already declined. ' +
  'If the objective is still deliverable exactly as stated, continue with ' +
  'it; otherwise tell the person you could not confirm in time and that ' +
  'your customer will call back to confirm, then wind the call down ' +
  'politely.'

export async function askSupervisor(
  callId: string,
  question: string
): Promise<string> {
  const event = await CallService.emit(callId, 'question', { question })
  const answer = await CallService.awaitAnswer(
    callId,
    event.seq,
    ANSWER_TIMEOUT_MS
  )

  return answer ?? NO_ANSWER_FALLBACK
}

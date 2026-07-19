import {
  ANSWER_TIMEOUT_MS,
  NO_ANSWER_FALLBACK
} from '@/modules/calls/supervisor'

// Holds the one supervisor question awaiting an operator reply. A second
// question supersedes the first — resolving it right away, so its timer can
// never fire later and clear the slot the newer question owns.
export function createQuestionSlot(timeoutMs: number = ANSWER_TIMEOUT_MS) {
  let pending: ((answer: string) => void) | undefined

  return {
    ask(): Promise<string> {
      return new Promise(resolve => {
        pending?.(NO_ANSWER_FALLBACK)

        // Superseding clears the previous timer, so whichever timer fires
        // always owns the current slot.
        const timer = setTimeout(() => {
          pending = undefined
          resolve(NO_ANSWER_FALLBACK)
        }, timeoutMs)

        pending = answer => {
          clearTimeout(timer)
          pending = undefined
          resolve(answer)
        }
      })
    },
    answer(text: string) {
      pending?.(text)
    },
    close() {
      pending?.(NO_ANSWER_FALLBACK)
    }
  }
}

import { describe, expect, it } from 'bun:test'

import { createQuestionSlot } from '@/modules/agent-test/question-slot'

describe('createQuestionSlot', () => {
  it('resolves the pending question with the operator answer', async () => {
    const slot = createQuestionSlot(1000)
    const asked = slot.ask()

    slot.answer('under the name Henrique')

    expect(await asked).toBe('under the name Henrique')
  })

  it('falls back when no answer arrives before the timeout', async () => {
    const slot = createQuestionSlot(20)

    expect(await slot.ask()).toContain('did not reply in time')
  })

  it('supersedes an earlier question so the newer one still gets answered', async () => {
    const slot = createQuestionSlot(60)
    const first = slot.ask()

    await Bun.sleep(40)

    const second = slot.ask()

    expect(await first).toContain('did not reply in time')

    // Past the first question's original deadline: its timer must not clear
    // the slot the second question owns, or this answer would be dropped.
    await Bun.sleep(30)
    slot.answer('the terrace is fine')

    expect(await second).toBe('the terrace is fine')
  })

  it('ignores an answer when nothing is pending', () => {
    const slot = createQuestionSlot(20)

    expect(() => slot.answer('nobody asked')).not.toThrow()
  })

  it('releases a pending question on close', async () => {
    const slot = createQuestionSlot(10_000)
    const asked = slot.ask()

    slot.close()

    expect(await asked).toContain('did not reply in time')
  })
})

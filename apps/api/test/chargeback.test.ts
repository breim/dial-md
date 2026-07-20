import { describe, expect, it } from 'bun:test'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY
delete process.env.XAI_API_KEY

const { app } = await import('@/app')
const { reversedAmount } = await import('@/modules/billing/webhook')
const { Ledger } = await import('@/modules/credits/ledger')
const { AccountService } = await import('@/modules/accounts/service')

const json = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
) =>
  app.handle(
    new Request(`http://test.local${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    })
  )

const setupAgent = async (name: string, amountUsdCents = 1500) => {
  const agent = await (
    await json('/api/v1/agents', {
      name,
      email: `${name.toLowerCase()}@test.local`
    })
  ).json()

  await Ledger.topupFromStripe(
    agent.account_id,
    amountUsdCents,
    `cs_${agent.account_id}`
  )

  return agent
}

describe('reversedAmount', () => {
  const charge = (amount: number, amount_refunded: number) => ({
    amount,
    amount_refunded
  })

  it('takes the whole grant on a dispute regardless of the charge', () => {
    expect(reversedAmount(1500, charge(1500, 0), true)).toBe(1500)
  })

  it('claws back a full refund in full', () => {
    expect(reversedAmount(1500, charge(1500, 1500), false)).toBe(1500)
  })

  it('claws back a partial refund proportionally', () => {
    expect(reversedAmount(1500, charge(1500, 500), false)).toBe(500)
    expect(reversedAmount(7500, charge(7500, 2500), false)).toBe(2500)
  })

  it('never reverses more than was credited', () => {
    expect(reversedAmount(375, charge(100, 100), false)).toBe(375)
    expect(reversedAmount(0, charge(1500, 1500), false)).toBe(0)
  })

  it('does not divide by zero on a zero-amount charge', () => {
    expect(reversedAmount(1500, charge(0, 0), false)).toBe(0)
  })
})

describe('Ledger.clawback', () => {
  it('reverses credit and is idempotent on the stripe event id', async () => {
    const agent = await setupAgent('ClawBot')

    expect(
      await Ledger.clawback(
        agent.account_id,
        1500,
        `evt_claw_1_${agent.account_id}`
      )
    ).toBe(1500)
    expect(await Ledger.balance(agent.account_id)).toBe(0)

    expect(
      await Ledger.clawback(
        agent.account_id,
        1500,
        `evt_claw_1_${agent.account_id}`
      )
    ).toBe(0)
    expect(await Ledger.balance(agent.account_id)).toBe(0)
  })

  it('lets the balance go negative when the credit was already spent', async () => {
    const agent = await setupAgent('SpentBot', 1500)

    await Ledger.add(agent.account_id, 'debit', 1400)
    await Ledger.clawback(
      agent.account_id,
      1500,
      `evt_claw_2_${agent.account_id}`
    )

    expect(await Ledger.balance(agent.account_id)).toBe(-1400)
  })

  it('ignores a non-positive reversal', async () => {
    const agent = await setupAgent('ZeroClawBot')

    expect(
      await Ledger.clawback(
        agent.account_id,
        0,
        `evt_claw_3_${agent.account_id}`
      )
    ).toBe(0)
    expect(await Ledger.balance(agent.account_id)).toBe(1500)
  })
})

describe('suspended accounts', () => {
  it('refuses authenticated calls with 403 once suspended', async () => {
    const agent = await setupAgent('SuspendBot')
    const auth = { authorization: `Bearer ${agent.api_key}` }

    expect(
      (
        await json(
          '/api/v1/calls',
          {
            to_number: '+5511999990000',
            objective: 'Book a table',
            max_duration_minutes: 5
          },
          auth
        )
      ).status
    ).not.toBe(403)

    await AccountService.suspend(agent.account_id)

    const blocked = await json(
      '/api/v1/calls',
      {
        to_number: '+5511999990000',
        objective: 'Book a table',
        max_duration_minutes: 5
      },
      auth
    )

    expect(blocked.status).toBe(403)
    expect((await blocked.json()).error).toContain('suspended')
  })

  it('blocks top-ups from a suspended account too', async () => {
    const agent = await setupAgent('SuspendTopupBot')

    await AccountService.suspend(agent.account_id)

    const blocked = await json(
      '/api/v1/topups',
      { pack: 'starter' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    expect(blocked.status).toBe(403)
  })
})

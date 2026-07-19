import { describe, expect, it } from 'bun:test'

import type { ProviderCallStatus } from '@/modules/calls/provider'

process.env.BASE_URL = 'http://test.local'
delete process.env.STRIPE_SECRET_KEY
delete process.env.XAI_API_KEY
delete process.env.ELEVENLABS_API_KEY
delete process.env.ELEVENLABS_WEBHOOK_SECRET

const { app } = await import('@/app')
const { providerRegistry } = await import('@/modules/calls/registry')
const { Ledger } = await import('@/modules/credits/ledger')
const { CallService, reconcileLastCheck } =
  await import('@/modules/calls/service')
const { db } = await import('@/db/client')
const { calls } = await import('@/db/schema')
const { eq } = await import('drizzle-orm')
const { createTranscriptPersister } = await import('@/providers/xai-session')

let mockStatus: ProviderCallStatus | null = null

providerRegistry.register({
  id: 'mock',
  capabilities: {
    languages: ['pt-BR', 'en', 'es', 'de'],
    supportedRegions: ['us', 'eu', 'br', 'in'],
    dtmf: false,
    costPerMinuteUsd: 0.01
  },
  startCall: input =>
    Promise.resolve({ providerCallId: `mock_${input.callId}` }),
  getStatus: () =>
    mockStatus
      ? Promise.resolve(mockStatus)
      : Promise.reject(new Error('no mock status configured'))
})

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

const get = (path: string, headers: Record<string, string> = {}) =>
  app.handle(new Request(`http://test.local${path}`, { headers }))

const del = (path: string, headers: Record<string, string> = {}) =>
  app.handle(
    new Request(`http://test.local${path}`, { method: 'DELETE', headers })
  )

const setupAgent = async (name: string, amountUsdCents = 1500) => {
  const agent = await (
    await json('/api/v1/agents', {
      name,
      email: `${name.toLowerCase()}@test.local`
    })
  ).json()

  if (amountUsdCents > 0) {
    await Ledger.topupFromStripe(
      agent.account_id,
      amountUsdCents,
      `cs_${agent.account_id}`
    )
  }

  return agent
}

const createCall = (apiKey: string, overrides: Record<string, unknown> = {}) =>
  json(
    '/api/v1/calls',
    {
      to_number: '+5511999990000',
      objective: 'Book a table for 2 at 8pm under the name Henrique',
      max_duration_minutes: 5,
      ...overrides
    },
    { authorization: `Bearer ${apiKey}` }
  )

const settleViaWebhook = (providerCallId: string, durationSecs: number) =>
  json('/webhooks/elevenlabs', {
    type: 'post_call_transcription',
    data: {
      conversation_id: providerCallId,
      transcript: [{ role: 'agent', message: 'done' }],
      analysis: {
        call_successful: 'success',
        transcript_summary: 'message delivered'
      },
      metadata: { call_duration_secs: durationSecs }
    }
  })

describe('POST /api/v1/calls keypad routing', () => {
  it('returns 503 when expects_keypad finds no dtmf-capable provider', async () => {
    const agent = await setupAgent('KeypadBot')
    const res = await createCall(agent.api_key, { expects_keypad: true })

    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain('keypad')
  })
})

describe('POST /api/v1/calls', () => {
  it('returns 402 when the balance cannot cover the hold', async () => {
    const agent = await setupAgent('BrokeBot', 0)
    const res = await createCall(agent.api_key)

    expect(res.status).toBe(402)
  })

  it('holds the destination-rate estimate and starts the call via the picked provider', async () => {
    const agent = await setupAgent('CallBot')
    const res = await createCall(agent.api_key)

    expect(res.status).toBe(201)

    const call = await res.json()

    expect(call.status).toBe('in_progress')
    expect(call.provider).toBe('mock')
    expect(call.region).toBe('br')
    expect(await Ledger.balance(agent.account_id)).toBe(1360)

    const events = await (
      await get(`/api/v1/calls/${call.call_id}/events`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(events.events.map((e: { type: string }) => e.type)).toContain(
      'call_started'
    )
  })

  it('returns 503 when no provider supports the language', async () => {
    const agent = await setupAgent('FrenchBot')
    const res = await createCall(agent.api_key, { language: 'fr' })

    expect(res.status).toBe(503)
  })

  it('matches providers on the primary language subtag, not the exact tag', async () => {
    const agent = await setupAgent('RegionalLangBot')
    const res = await createCall(agent.api_key, { language: 'pt-PT' })

    expect(res.status).toBe(201)
  })

  it('rejects blocked and malformed numbers', async () => {
    const agent = await setupAgent('BlockBot')

    expect(
      (await createCall(agent.api_key, { to_number: '+5590012345678' })).status
    ).toBe(422)
    expect((await createCall(agent.api_key, { to_number: '190' })).status).toBe(
      422
    )
  })

  it('normalizes human-formatted numbers before validating', async () => {
    const agent = await setupAgent('FormatBot')
    const res = await createCall(agent.api_key, {
      to_number: '+34 695 46 49 18'
    })

    expect(res.status).toBe(201)
    expect((await res.json()).to_number).toBe('+34695464918')
  })

  it('rejects masked numbers with an actionable message', async () => {
    const agent = await setupAgent('MaskBot')
    const res = await createCall(agent.api_key, {
      to_number: '+346****4918'
    })

    expect(res.status).toBe(422)
    expect(await res.text()).toContain('Masked digits')
  })

  it('hides calls from other accounts', async () => {
    const owner = await setupAgent('OwnerBot')
    const call = await (await createCall(owner.api_key)).json()
    const intruder = await setupAgent('IntruderBot', 0)
    const res = await get(`/api/v1/calls/${call.call_id}`, {
      authorization: `Bearer ${intruder.api_key}`
    })

    expect(res.status).toBe(404)
  })
})

describe('call language defaults', () => {
  it('defaults to the destination country language when none is given', async () => {
    const agent = await setupAgent('LangDefaultBot')

    const de = await (
      await createCall(agent.api_key, { to_number: '+4915112345678' })
    ).json()

    expect(de.language).toBe('de-DE')

    const us = await (
      await createCall(agent.api_key, { to_number: '+14155551234' })
    ).json()

    expect(us.language).toBe('en-US')

    const br = await (await createCall(agent.api_key)).json()

    expect(br.language).toBe('pt-BR')
  })

  it('lets an explicit language override the country default', async () => {
    const agent = await setupAgent('LangOverrideBot')
    const res = await createCall(agent.api_key, { language: 'en-US' })

    expect((await res.json()).language).toBe('en-US')
  })
})

describe('destination pricing', () => {
  it('rejects destinations outside the supported regions', async () => {
    const agent = await setupAgent('WorldBot')

    expect(
      (await createCall(agent.api_key, { to_number: '+447911123456' })).status
    ).toBe(422)
    expect(
      (await createCall(agent.api_key, { to_number: '+18685551234' })).status
    ).toBe(422)
  })

  it('holds and settles at the destination rate, not a flat one', async () => {
    const agent = await setupAgent('UsRateBot')
    const res = await createCall(agent.api_key, {
      to_number: '+14155551234'
    })
    const call = await res.json()

    expect(call.region).toBe('us')
    expect(await Ledger.balance(agent.account_id)).toBe(1400)

    await settleViaWebhook(`mock_${call.call_id}`, 30)

    const settled = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(settled.cost_usd).toBe(0.2)
    expect(await Ledger.balance(agent.account_id)).toBe(1480)
  })
})

describe('settlement via provider webhook', () => {
  it('releases the hold, debits actual minutes and ignores the analysis blob', async () => {
    const agent = await setupAgent('SettleBot')
    const call = await (await createCall(agent.api_key)).json()
    const providerCallId = `mock_${call.call_id}`

    expect((await settleViaWebhook(providerCallId, 150)).status).toBe(200)

    const settled = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(settled.status).toBe('completed')
    expect(settled.minutes_charged).toBe(3)
    expect(settled.cost_usd).toBe(0.84)
    // The provider's own analysis is no longer mapped: settlement grades
    // every call from the transcript, and grading is unconfigured in tests.
    expect(settled.outcome).toBeNull()
    expect(await Ledger.balance(agent.account_id)).toBe(1416)
  })

  it('never debits past the hold when a provider overruns the cap', async () => {
    const agent = await setupAgent('OverrunBot')
    const call = await (
      await createCall(agent.api_key, { max_duration_minutes: 2 })
    ).json()

    // 40 minutes against a 2-minute hold: the ElevenLabs leg takes no
    // carrier-side cap, so settlement is the only thing standing between an
    // overrun and a negative balance.
    await settleViaWebhook(`mock_${call.call_id}`, 40 * 60)

    const settled = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(settled.minutes_charged).toBe(2)
    expect(settled.cost_usd).toBe(0.56)
    expect(await Ledger.balance(agent.account_id)).toBe(1500 - 56)
  })

  it('keeps a transcript persisted during the call when settlement carries none', async () => {
    const agent = await setupAgent('NoClobberBot')
    const call = await (await createCall(agent.api_key)).json()
    const liveTranscript = [{ role: 'agent', message: 'gravado ao vivo' }]

    await db
      .update(calls)
      .set({ transcript: liveTranscript })
      .where(eq(calls.id, call.call_id))

    await CallService.settle({
      providerCallId: `mock_${call.call_id}`,
      durationSecs: 45
    })

    const settled = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(settled.status).toBe('completed')
    expect(settled.transcript).toEqual(liveTranscript)
    expect(settled.outcome).toBeNull()
  })

  it('is idempotent on webhook retries', async () => {
    const agent = await setupAgent('RetryBot')
    const call = await (await createCall(agent.api_key)).json()
    const providerCallId = `mock_${call.call_id}`

    await settleViaWebhook(providerCallId, 60)
    await settleViaWebhook(providerCallId, 60)

    expect(await Ledger.balance(agent.account_id)).toBe(1472)
  })
})

describe('live transcript persistence', () => {
  it('persists the live transcript until the call is scrubbed, then never again', async () => {
    const agent = await setupAgent('ScrubRaceBot')
    const call = await (await createCall(agent.api_key)).json()
    const transcript = [{ role: 'agent' as const, message: 'ao vivo' }]
    const persist = createTranscriptPersister(call.call_id, transcript)

    await persist()

    const [live] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, call.call_id))

    expect(live.transcript).toEqual(transcript)

    await CallService.scrub(call.call_id)
    transcript.push({ role: 'agent', message: 'chegou atrasado' })

    await persist()

    const [scrubbed] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, call.call_id))

    expect(scrubbed.transcript).toBeNull()
  })
})

describe('reconciliation via provider status polling', () => {
  it('settles the call when the provider reports done and no webhook arrived', async () => {
    const agent = await setupAgent('PollSettleBot')
    const call = await (await createCall(agent.api_key)).json()

    mockStatus = {
      state: 'done',
      answered: true,
      durationSecs: 25,
      transcript: [{ role: 'agent', message: 'recado entregue' }],
      outcome: {
        objective_met: true,
        summary: 'recado entregue',
        details: '',
        follow_ups: []
      }
    }

    const settled = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(settled.status).toBe('completed')
    expect(settled.minutes_charged).toBe(1)
    expect(new Date(settled.ended_at) >= new Date(settled.created_at)).toBe(
      true
    )
    expect(await Ledger.balance(agent.account_id)).toBe(1472)

    mockStatus = null
  })

  it('emits call_answered exactly once across repeated polls', async () => {
    const agent = await setupAgent('AnswerEventBot')
    const call = await (await createCall(agent.api_key)).json()
    const auth = { authorization: `Bearer ${agent.api_key}` }

    mockStatus = { state: 'in_progress', answered: true }

    await get(`/api/v1/calls/${call.call_id}/events`, auth)
    reconcileLastCheck.delete(call.call_id)
    await get(`/api/v1/calls/${call.call_id}/events`, auth)

    const { events } = await (
      await get(`/api/v1/calls/${call.call_id}/events`, auth)
    ).json()

    expect(
      events.filter((e: { type: string }) => e.type === 'call_answered').length
    ).toBe(1)

    mockStatus = null
  })

  it('fails the call and releases the hold when the provider reports failure', async () => {
    const agent = await setupAgent('ProviderFailBot')
    const call = await (await createCall(agent.api_key)).json()
    const auth = { authorization: `Bearer ${agent.api_key}` }

    mockStatus = { state: 'failed', answered: false }

    const failed = await (
      await get(`/api/v1/calls/${call.call_id}`, auth)
    ).json()

    expect(failed.status).toBe('failed')
    expect(await Ledger.balance(agent.account_id)).toBe(1500)

    const { events } = await (
      await get(`/api/v1/calls/${call.call_id}/events`, auth)
    ).json()

    expect(events.map((e: { type: string }) => e.type)).toContain('call_failed')

    mockStatus = null
  })
})

describe('reconciliation sweeper and settlement races', () => {
  it('sweeps zombie calls past the hard cap and releases the hold', async () => {
    const agent = await setupAgent('ZombieBot')
    const call = await (await createCall(agent.api_key)).json()

    await db
      .update(calls)
      .set({ createdAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(calls.id, call.call_id))
    mockStatus = { state: 'in_progress', answered: true }

    await CallService.sweepInProgressCalls()

    const swept = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(swept.status).toBe('failed')
    expect(await Ledger.balance(agent.account_id)).toBe(1500)

    mockStatus = null
  })

  it('reclaims a call stranded in queued and releases its hold', async () => {
    const agent = await setupAgent('StrandedBot')
    const call = await (await createCall(agent.api_key)).json()

    // Reproduces a process death between the hold commit and startCall: the
    // row never leaves queued, so nothing else would ever reclaim it.
    await db
      .update(calls)
      .set({
        status: 'queued',
        providerCallId: null,
        createdAt: new Date(Date.now() - 6 * 60_000)
      })
      .where(eq(calls.id, call.call_id))

    expect(await Ledger.balance(agent.account_id)).toBe(1360)

    await CallService.sweepQueuedCalls()

    const swept = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(swept.status).toBe('failed')
    expect(await Ledger.balance(agent.account_id)).toBe(1500)
  })

  it('leaves a freshly queued call alone until the grace elapses', async () => {
    const agent = await setupAgent('FreshQueueBot')
    const call = await (await createCall(agent.api_key)).json()

    await db
      .update(calls)
      .set({ status: 'queued', providerCallId: null })
      .where(eq(calls.id, call.call_id))

    await CallService.sweepQueuedCalls()

    const swept = await (
      await get(`/api/v1/calls/${call.call_id}`, {
        authorization: `Bearer ${agent.api_key}`
      })
    ).json()

    expect(swept.status).toBe('queued')
    expect(await Ledger.balance(agent.account_id)).toBe(1360)
  })

  it('ignores a late webhook after the call was already poll-settled', async () => {
    const agent = await setupAgent('LateHookBot')
    const call = await (await createCall(agent.api_key)).json()

    mockStatus = { state: 'done', answered: true, durationSecs: 90 }

    await get(`/api/v1/calls/${call.call_id}`, {
      authorization: `Bearer ${agent.api_key}`
    })

    expect(await Ledger.balance(agent.account_id)).toBe(1444)

    await settleViaWebhook(`mock_${call.call_id}`, 90)

    expect(await Ledger.balance(agent.account_id)).toBe(1444)

    mockStatus = null
  })
})

describe('supervisor questions', () => {
  it('relays a supervisor answer back to the ask-supervisor tool', async () => {
    const agent = await setupAgent('SupervisorBot')
    const call = await (await createCall(agent.api_key)).json()

    const toolCall = json('/webhooks/elevenlabs/tools/ask-supervisor', {
      call_id: call.call_id,
      question: 'They ask about corkage fee, is that ok?'
    })

    await Bun.sleep(100)
    await json(
      `/api/v1/calls/${call.call_id}/answers`,
      { answer: 'Yes, up to R$40 is fine.' },
      { authorization: `Bearer ${agent.api_key}` }
    )

    const res = await toolCall

    expect(res.status).toBe(200)
    expect((await res.json()).answer).toContain('R$40')
  })
})

describe('call data erasure', () => {
  it('erases personal data on request but keeps billing records', async () => {
    const agent = await setupAgent('EraseBot')
    const call = await (await createCall(agent.api_key)).json()
    const auth = { authorization: `Bearer ${agent.api_key}` }

    await settleViaWebhook(`mock_${call.call_id}`, 150)

    const res = await del(`/api/v1/calls/${call.call_id}`, auth)

    expect(res.status).toBe(200)
    expect((await res.json()).deleted).toBe(true)

    const scrubbed = await (
      await get(`/api/v1/calls/${call.call_id}`, auth)
    ).json()

    expect(scrubbed.to_number).toBe('[deleted]')
    expect(scrubbed.objective).toBe('[deleted]')
    expect(scrubbed.transcript).toBeNull()
    expect(scrubbed.outcome).toBeNull()
    expect(scrubbed.minutes_charged).toBe(3)
    expect(scrubbed.cost_usd).toBe(0.84)

    const { events } = await (
      await get(`/api/v1/calls/${call.call_id}/events`, auth)
    ).json()

    expect(events).toEqual([])
  })

  it('does not let a late webhook resurrect erased data', async () => {
    const agent = await setupAgent('ResurrectBot')
    const call = await (await createCall(agent.api_key)).json()
    const auth = { authorization: `Bearer ${agent.api_key}` }

    await settleViaWebhook(`mock_${call.call_id}`, 60)
    await del(`/api/v1/calls/${call.call_id}`, auth)
    await settleViaWebhook(`mock_${call.call_id}`, 60)

    const scrubbed = await (
      await get(`/api/v1/calls/${call.call_id}`, auth)
    ).json()

    expect(scrubbed.transcript).toBeNull()
    expect(scrubbed.to_number).toBe('[deleted]')
  })

  it('refuses erasure while the call is still running', async () => {
    const agent = await setupAgent('EarlyEraseBot')
    const call = await (await createCall(agent.api_key)).json()

    const res = await del(`/api/v1/calls/${call.call_id}`, {
      authorization: `Bearer ${agent.api_key}`
    })

    expect(res.status).toBe(409)
  })

  it('hides erasure of calls from other accounts', async () => {
    const owner = await setupAgent('EraseOwnerBot')
    const call = await (await createCall(owner.api_key)).json()
    const intruder = await setupAgent('EraseIntruderBot', 0)

    const res = await del(`/api/v1/calls/${call.call_id}`, {
      authorization: `Bearer ${intruder.api_key}`
    })

    expect(res.status).toBe(404)
  })

  it('erases calls past the 12-month retention window automatically', async () => {
    const agent = await setupAgent('RetentionBot')
    const call = await (await createCall(agent.api_key)).json()
    const auth = { authorization: `Bearer ${agent.api_key}` }

    await settleViaWebhook(`mock_${call.call_id}`, 60)
    await db
      .update(calls)
      .set({ createdAt: new Date(Date.now() - 366 * 24 * 60 * 60_000) })
      .where(eq(calls.id, call.call_id))

    await CallService.sweepExpiredCallData()

    const scrubbed = await (
      await get(`/api/v1/calls/${call.call_id}`, auth)
    ).json()

    expect(scrubbed.to_number).toBe('[deleted]')
    expect(scrubbed.transcript).toBeNull()
  })
})

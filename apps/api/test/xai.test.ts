import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'bun:test'

import {
  extractDialmdCallId,
  verifyXaiSignature
} from '@/modules/calls/xai-webhook'
import type { XaiConfig } from '@/providers/xai'
import { buildDialTwiml, mapTwilioStatus } from '@/providers/xai'

const xaiConfig: XaiConfig = {
  apiKey: 'xai-key',
  sipNumber: '+15550001111',
  twilio: {
    accountSid: 'AC123',
    authToken: 'token',
    fromNumbers: { us: '+15550002222' }
  }
}

describe('mapTwilioStatus', () => {
  it('maps completed to done with the duration', () => {
    expect(mapTwilioStatus('completed', 95)).toEqual({
      state: 'done',
      answered: true,
      durationSecs: 95,
      transcript: undefined
    })
  })

  it('maps terminal failures to failed', () => {
    for (const status of ['busy', 'failed', 'no-answer', 'canceled']) {
      expect(mapTwilioStatus(status).state).toBe('failed')
    }
  })

  it('maps in-progress to answered and ringing to not answered', () => {
    expect(mapTwilioStatus('in-progress')).toEqual({
      state: 'in_progress',
      answered: true
    })
    expect(mapTwilioStatus('ringing')).toEqual({
      state: 'in_progress',
      answered: false
    })
    expect(mapTwilioStatus('queued').answered).toBe(false)
  })
})

describe('buildDialTwiml', () => {
  it('bridges into the xAI SIP endpoint over TLS with the call id header', () => {
    const twiml = buildDialTwiml(xaiConfig, 'call_abc')

    expect(twiml).toContain(
      'sip:+15550001111@sip.voice.x.ai;transport=tls?x-dialmd-call-id=call_abc'
    )
    expect(twiml).toContain('answerOnBridge="true"')
    expect(twiml).not.toContain('username=')
  })

  it('includes SIP credentials when configured', () => {
    const twiml = buildDialTwiml(
      { ...xaiConfig, sipUsername: 'user', sipPassword: 'pass' },
      'call_abc'
    )

    expect(twiml).toContain('username="user" password="pass"')
  })
})

describe('verifyXaiSignature', () => {
  const sign = (secret: Buffer, id: string, timestamp: string, body: string) =>
    createHmac('sha256', secret)
      .update(`${id}.${timestamp}.${body}`)
      .digest('base64')

  it('accepts a valid signature with a whsec_ secret', () => {
    const raw = Buffer.from('super-secret')
    const secret = `whsec_${raw.toString('base64')}`
    const body = '{"type":"realtime.call.incoming"}'
    const signature = `v1,${sign(raw, 'msg_1', '1700000000', body)}`

    expect(
      verifyXaiSignature(
        secret,
        { id: 'msg_1', timestamp: '1700000000', signature },
        body
      )
    ).toBe(true)
  })

  it('rejects a tampered body and missing headers', () => {
    const raw = Buffer.from('super-secret')
    const secret = `whsec_${raw.toString('base64')}`
    const signature = `v1,${sign(raw, 'msg_1', '1700000000', 'original')}`

    expect(
      verifyXaiSignature(
        secret,
        { id: 'msg_1', timestamp: '1700000000', signature },
        'tampered'
      )
    ).toBe(false)
    expect(verifyXaiSignature(secret, { id: 'msg_1' }, 'original')).toBe(false)
  })
})

describe('extractDialmdCallId', () => {
  it('reads the header from array and object shapes, case-insensitively', () => {
    expect(
      extractDialmdCallId([{ name: 'X-Dialmd-Call-Id', value: 'call_1' }])
    ).toBe('call_1')
    expect(extractDialmdCallId({ 'X-DIALMD-CALL-ID': 'call_2' })).toBe('call_2')
    expect(extractDialmdCallId({ From: '+1555' })).toBeNull()
    expect(extractDialmdCallId(undefined)).toBeNull()
  })
})

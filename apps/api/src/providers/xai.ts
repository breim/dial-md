import type {
  CallOutcome,
  ProviderCallStatus,
  ProviderCapabilities,
  StartCallInput,
  VoiceCallProvider
} from '@/modules/calls/provider'
import type { Region } from '@/modules/calls/regions'
import { configuredRegions } from '@/modules/calls/regions'
import {
  bindCallSid,
  discardPendingCall,
  initXaiSessions,
  inputForSid,
  registerPendingCall,
  transcriptForSid
} from '@/providers/xai-session'
import { summarizeCall } from '@/providers/xai-summary'

export interface XaiConfig {
  apiKey: string
  sipNumber: string
  summaryModel: string
  sipUsername?: string
  sipPassword?: string
  twilio: {
    accountSid: string
    authToken: string
    fromNumbers: Partial<Record<Region, string>>
  }
}

const TWILIO_API_URL = 'https://api.twilio.com/2010-04-01/Accounts'

const FAILED_TWILIO_STATUSES = ['busy', 'failed', 'no-answer', 'canceled']

// Long enough for settlement to consume the cached summary across reconcile
// polls; afterwards the entry would only leak.
const SUMMARY_RETENTION_MS = 10 * 60_000

export function mapTwilioStatus(
  status: string,
  durationSecs?: number,
  transcript?: unknown
): ProviderCallStatus {
  if (status === 'completed') {
    return { state: 'done', answered: true, durationSecs, transcript }
  }

  if (FAILED_TWILIO_STATUSES.includes(status)) {
    return { state: 'failed', answered: false }
  }

  return { state: 'in_progress', answered: status === 'in-progress' }
}

// xAI has no outbound-call API: Twilio originates the PSTN leg and bridges
// the answered call into xAI's SIP endpoint, which fires the incoming-call
// webhook our session driver answers.
export function buildDialTwiml(config: XaiConfig, callId: string): string {
  const sipUri = `sip:${config.sipNumber}@sip.voice.x.ai;transport=tls?x-dialmd-call-id=${callId}`
  const auth =
    config.sipUsername && config.sipPassword
      ? ` username="${config.sipUsername}" password="${config.sipPassword}"`
      : ''

  return `<Response><Dial answerOnBridge="true"><Sip${auth}>${sipUri}</Sip></Dial></Response>`
}

export class XaiProvider implements VoiceCallProvider {
  readonly id = 'xai'

  readonly capabilities: ProviderCapabilities

  constructor(private readonly config: XaiConfig) {
    this.capabilities = {
      languages: [
        'en',
        'es',
        'pt',
        'fr',
        'de',
        'it',
        'ru',
        'ar',
        'hi',
        'bn',
        'id',
        'zh',
        'ja',
        'ko',
        'tr',
        'vi'
      ],
      supportedRegions: configuredRegions(config.twilio.fromNumbers),
      steering: false,
      // The xAI realtime SIP API only receives DTMF; sending digits needs
      // the Twilio conference re-architecture (planned separately).
      dtmf: false,
      costPerMinuteUsd: 0.06
    }
    initXaiSessions(config.apiKey)
  }

  private twilioAuth(): string {
    const { accountSid, authToken } = this.config.twilio

    return `Basic ${btoa(`${accountSid}:${authToken}`)}`
  }

  async startCall(input: StartCallInput): Promise<{ providerCallId: string }> {
    const fromNumber = this.config.twilio.fromNumbers[input.region]

    if (!fromNumber) {
      throw new Error(
        `No Twilio caller ID configured for region ${input.region}`
      )
    }

    registerPendingCall(input)

    const response = await fetch(
      `${TWILIO_API_URL}/${this.config.twilio.accountSid}/Calls.json`,
      {
        method: 'POST',
        headers: {
          authorization: this.twilioAuth(),
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          To: input.toNumber,
          From: fromNumber,
          Twiml: buildDialTwiml(this.config, input.callId)
        })
      }
    )

    if (!response.ok) {
      discardPendingCall(input.callId)
      throw new Error(
        `Twilio outbound call failed: ${response.status} ${await response.text()}`
      )
    }

    const data = (await response.json()) as { sid?: string }

    if (!data.sid) {
      discardPendingCall(input.callId)
      throw new Error('Twilio did not return a call sid')
    }

    bindCallSid(input.callId, data.sid)

    return { providerCallId: data.sid }
  }

  async getStatus(providerCallId: string): Promise<ProviderCallStatus> {
    const response = await fetch(
      `${TWILIO_API_URL}/${this.config.twilio.accountSid}/Calls/${providerCallId}.json`,
      { headers: { authorization: this.twilioAuth() } }
    )

    if (!response.ok) {
      throw new Error(
        `Twilio call lookup failed: ${response.status} ${await response.text()}`
      )
    }

    const data = (await response.json()) as {
      status?: string
      duration?: string | null
    }

    const status = mapTwilioStatus(
      data.status ?? '',
      data.duration ? Number(data.duration) : undefined,
      transcriptForSid(providerCallId) ?? undefined
    )

    if (status.state === 'done') {
      status.outcome = (await this.summarize(providerCallId)) ?? undefined
    }

    return status
  }

  private readonly summaries = new Map<string, Promise<CallOutcome | null>>()

  // The cached promise dedupes concurrent reconcile polls so the summary
  // model is billed once per call.
  private summarize(providerCallId: string): Promise<CallOutcome | null> {
    const input = inputForSid(providerCallId)
    const transcript = transcriptForSid(providerCallId)

    if (!input || !transcript?.length) {
      return Promise.resolve(null)
    }

    let pending = this.summaries.get(providerCallId)

    if (!pending) {
      pending = summarizeCall(
        {
          objective: input.objective,
          context: input.context,
          transcript
        },
        { apiKey: this.config.apiKey, model: this.config.summaryModel }
      )
      this.summaries.set(providerCallId, pending)
      setTimeout(
        () => this.summaries.delete(providerCallId),
        SUMMARY_RETENTION_MS
      )
    }

    return pending
  }
}

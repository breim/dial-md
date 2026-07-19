import type {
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
  registerPendingCall,
  transcriptForSid
} from '@/providers/xai-session'

export interface XaiConfig {
  apiKey: string
  sipNumber: string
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
          Twiml: buildDialTwiml(this.config, input.callId),
          // The only cap that survives a redeploy. The in-process timer in
          // xai-session dies with the process, and Twilio's own default is
          // four hours — far past any hold we take.
          TimeLimit: String(Math.ceil(input.maxDurationMinutes * 60))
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

    // No outcome here: settlement grades every call from the persisted
    // transcript, which also survives a restart between hangup and poll.
    return mapTwilioStatus(
      data.status ?? '',
      data.duration ? Number(data.duration) : undefined,
      transcriptForSid(providerCallId) ?? undefined
    )
  }
}

import type { Region } from '@/modules/calls/regions'

export interface StartCallInput {
  callId: string
  toNumber: string
  region: Region
  objective: string
  context?: string
  language: string
  maxDurationMinutes: number
}

export interface ProviderCapabilities {
  languages: string[]
  supportedRegions: Region[]
  dtmf: boolean
  costPerMinuteUsd: number
}

export interface CallOutcome {
  objective_met: boolean
  summary: string
  details: string
  follow_ups: string[]
  do_not_call_requested: boolean
}

export interface ProviderCallStatus {
  state: 'in_progress' | 'processing' | 'done' | 'failed'
  answered: boolean
  durationSecs?: number
  transcript?: unknown
  outcome?: CallOutcome
}

export interface VoiceCallProvider {
  readonly id: string
  readonly capabilities: ProviderCapabilities
  startCall(input: StartCallInput): Promise<{ providerCallId: string }>
  getStatus?(providerCallId: string): Promise<ProviderCallStatus>
  endCall?(providerCallId: string): Promise<void>
}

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
  steering: boolean
  costPerMinuteUsd: number
}

export interface ProviderCallStatus {
  state: 'in_progress' | 'processing' | 'done' | 'failed'
  answered: boolean
  durationSecs?: number
  transcript?: unknown
  outcome?: unknown
}

export interface VoiceCallProvider {
  readonly id: string
  readonly capabilities: ProviderCapabilities
  startCall(input: StartCallInput): Promise<{ providerCallId: string }>
  getStatus?(providerCallId: string): Promise<ProviderCallStatus>
  steer?(providerCallId: string, guidance: string): Promise<void>
  endCall?(providerCallId: string): Promise<void>
}

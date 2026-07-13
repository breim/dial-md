import { API_BASE_URL } from '@/lib/site'

export interface ClaimPack {
  id: string
  name: string
  credit_usd: number
  amount_cents: number
  currency: string
}

export interface ClaimSummary {
  name: string
  status: 'pending_claim' | 'active'
  email: string | null
  email_verified: boolean
  balance_usd: number
  packs: ClaimPack[]
}

export const claimEndpoint = (token: string, path = '') =>
  `${API_BASE_URL}/api/v1/claim/${token}${path}`

export const formatPackPrice = (pack: ClaimPack) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: pack.currency.toUpperCase()
  }).format(pack.amount_cents / 100)

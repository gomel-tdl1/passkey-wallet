import type { Address } from 'viem'

// One source of scam reports. Each provider answers for one address.
export interface ScamProvider {
  name: string
  check(address: Address): Promise<ProviderResult>
}

export type ProviderResult =
  | { status: 'flagged'; reasons: string[]; sources: string[] }
  | { status: 'not_reported' }
  | { status: 'unavailable' }

// The list of every provider the scam check asks.
export const SCAM_PROVIDERS = Symbol('SCAM_PROVIDERS')

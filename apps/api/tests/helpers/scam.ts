import type { Address } from 'viem'
import type { ProviderResult } from '../../src/scam/provider.ts'

// Values shared by the scam tests. Tests that need a different value define their own.
export const SAMPLE_ADDRESS = `0x${'ab'.repeat(20)}` as Address
export const FLAGGED_FOR_PHISHING: ProviderResult = {
  status: 'flagged',
  reasons: ['Reported for phishing'],
  sources: ['SlowMist'],
}
export const NOT_REPORTED: ProviderResult = { status: 'not_reported' }
export const UNAVAILABLE: ProviderResult = { status: 'unavailable' }

// A signal that is never aborted, for calls that do not test cancellation.
export function notAborted(): AbortSignal {
  return new AbortController().signal
}

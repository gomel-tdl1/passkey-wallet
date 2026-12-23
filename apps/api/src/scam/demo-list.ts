import type { Address } from 'viem'
import type { ProviderResult, ScamProvider } from './provider.ts'

// A sample address that no one controls. It lets people try the warning on Sepolia without
// needing a real scam address (spec 003).
export const DEMO_SCAM_ADDRESS: Address = '0x5CA1AB1E00000000000000000000000000000000'
export const DEMO_SCAM_REASON =
  'Sample scam address for trying the warning. Sending here loses the ETH.'
export const DEMO_LIST_SOURCE = 'Passkey Wallet demo list'

export class DemoListProvider implements ScamProvider {
  readonly name = 'Demo list'

  // Compare lower case: viem's isAddressEqual rejects mixed case with a bad checksum.
  // The signal is not needed: this list is in memory and makes no outside request.
  async check(address: Address, _signal: AbortSignal): Promise<ProviderResult> {
    if (address.toLowerCase() !== DEMO_SCAM_ADDRESS.toLowerCase()) {
      return { status: 'not_reported' }
    }
    return { status: 'flagged', reasons: [DEMO_SCAM_REASON], sources: [DEMO_LIST_SOURCE] }
  }
}

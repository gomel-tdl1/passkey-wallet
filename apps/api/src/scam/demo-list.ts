import { DEMO_SCAM_ADDRESS } from '@passkey-wallet/shared'
import type { Address } from 'viem'
import type { ProviderResult, ScamProvider } from './provider.ts'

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

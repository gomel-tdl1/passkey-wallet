import type { Address, Hex } from 'viem'

// A wallet as the API returns it. The API and the page both name the fields this way.
export type WalletRecord = {
  passkeyId: string
  publicKeyX: Hex
  publicKeyY: Hex
  address: Address
}

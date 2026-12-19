import type { Address, Hex } from 'viem'
import { ADDRESS_HEX_PATTERN, BYTES32_HEX_PATTERN } from './hex.ts'

// A wallet as the API returns it. The API and the page both name the fields this way.
export type WalletRecord = {
  passkeyId: string
  publicKeyX: Hex
  publicKeyY: Hex
  address: Address
}

// What the page sends to save a wallet: the passkey's ID and public key. The address is the server's to
// calculate.
export type NewWallet = Pick<WalletRecord, 'passkeyId' | 'publicKeyX' | 'publicKeyY'>

// Checks an answer from the server before it is used. Returns undefined when any field is malformed,
// so that the page never opens a wallet from a bad answer.
export function parseWalletRecord(value: unknown): WalletRecord | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const fields = value as Record<string, unknown>
  const { passkeyId, publicKeyX, publicKeyY, address } = fields
  if (typeof passkeyId !== 'string' || passkeyId === '') return undefined
  if (typeof publicKeyX !== 'string' || !BYTES32_HEX_PATTERN.test(publicKeyX)) return undefined
  if (typeof publicKeyY !== 'string' || !BYTES32_HEX_PATTERN.test(publicKeyY)) return undefined
  if (typeof address !== 'string' || !ADDRESS_HEX_PATTERN.test(address)) return undefined
  return {
    passkeyId,
    publicKeyX: publicKeyX as Hex,
    publicKeyY: publicKeyY as Hex,
    address: address as Address,
  }
}

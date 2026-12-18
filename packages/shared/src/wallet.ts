import type { Address, Hex } from 'viem'

// A wallet as the API returns it. The API and the page both name the fields this way.
export type WalletRecord = {
  passkeyId: string
  publicKeyX: Hex
  publicKeyY: Hex
  address: Address
}

const BYTES32_HEX = /^0x[0-9a-fA-F]{64}$/
const ADDRESS_HEX = /^0x[0-9a-fA-F]{40}$/

// Checks an answer from the server before it is used. Returns undefined when any field is malformed,
// so that the page never opens a wallet from a bad answer.
export function parseWalletRecord(value: unknown): WalletRecord | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const fields = value as Record<string, unknown>
  const { passkeyId, publicKeyX, publicKeyY, address } = fields
  if (typeof passkeyId !== 'string' || passkeyId === '') return undefined
  if (typeof publicKeyX !== 'string' || !BYTES32_HEX.test(publicKeyX)) return undefined
  if (typeof publicKeyY !== 'string' || !BYTES32_HEX.test(publicKeyY)) return undefined
  if (typeof address !== 'string' || !ADDRESS_HEX.test(address)) return undefined
  return {
    passkeyId,
    publicKeyX: publicKeyX as Hex,
    publicKeyY: publicKeyY as Hex,
    address: address as Address,
  }
}

import { type Hex, pad, toHex } from 'viem'
import { BYTES32_SIZE } from './hex.ts'

// A P-256 public key coordinate in the form the wallet stores: 32 bytes of hex, with leading zeros.
export function coordinateToHex(value: bigint): Hex {
  return pad(toHex(value), { size: BYTES32_SIZE })
}

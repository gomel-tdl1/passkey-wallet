import { ADDRESS_HEX_PATTERN, BYTES32_HEX_PATTERN } from '@passkey-wallet/shared'
import { z } from 'zod'

// Hex values as the API receives them. Any letter case is accepted here; each caller decides
// whether to keep it or store one form.

export const addressSchema = z.string().regex(ADDRESS_HEX_PATTERN)

// 32 bytes, such as a hash or a public key coordinate.
export const bytes32Schema = z.string().regex(BYTES32_HEX_PATTERN)

// Any whole number of bytes, including none.
export const bytesSchema = z.string().regex(/^0x(?:[0-9a-fA-F]{2})*$/)

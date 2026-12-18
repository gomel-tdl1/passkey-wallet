import { z } from 'zod'

// Hex values as the API receives them. Any letter case is accepted here; each caller decides
// whether to keep it or store one form.

export const addressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/)

// 32 bytes, such as a hash or a public key coordinate.
export const bytes32Schema = z.string().regex(/^0x[0-9a-fA-F]{64}$/)

// Any whole number of bytes, including none.
export const bytesSchema = z.string().regex(/^0x(?:[0-9a-fA-F]{2})*$/)

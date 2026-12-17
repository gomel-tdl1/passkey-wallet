import { z } from 'zod'

// Any casing is accepted, and the address is kept in lower case. The hash does not depend on case,
// and a mixed-case value with a wrong checksum would make viem fail.
const addressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((address) => address.toLowerCase())
const bytesSchema = z.string().regex(/^0x(?:[0-9a-fA-F]{2})*$/)

// A JSON-RPC quantity: lower case, no leading zeros, and no more than 256 bits.
const quantitySchema = z
  .string()
  .regex(/^0x(0|[1-9a-f][0-9a-f]*)$/)
  .refine((value) => BigInt(value) < 2n ** 256n, { message: 'The number is larger than 256 bits' })

// The operation in JSON-RPC hex form. Paymaster fields and anything else are refused.
export const operationSchema = z
  .strictObject({
    sender: addressSchema,
    nonce: quantitySchema,
    callGasLimit: quantitySchema,
    verificationGasLimit: quantitySchema,
    preVerificationGas: quantitySchema,
    maxFeePerGas: quantitySchema,
    maxPriorityFeePerGas: quantitySchema,
    callData: bytesSchema,
    signature: bytesSchema,
    factory: addressSchema.optional(),
    factoryData: bytesSchema.optional(),
  })
  .refine(
    (operation) => (operation.factory === undefined) === (operation.factoryData === undefined),
    {
      message: 'factory and factoryData must be sent together',
      path: ['factoryData'],
    },
  )

export const sendTransferSchema = z.strictObject({ operation: operationSchema })
export type SendTransferInput = z.infer<typeof sendTransferSchema>
export type RpcOperation = z.infer<typeof operationSchema>

export const transferHashSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/)

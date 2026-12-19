import { expect, it } from 'vitest'
import { maxFeeOf } from '@/entities/transfer/model/maxFee.ts'

it('is the three gas limits added together, times the fee per gas', () => {
  const gas = {
    callGasLimit: 120_000n,
    verificationGasLimit: 600_000n,
    preVerificationGas: 60_000n,
  }

  expect(maxFeeOf(gas, 3_000_000_000n)).toBe(2_340_000_000_000_000n)
})

it('is zero when the fee per gas is zero', () => {
  const gas = { callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n }

  expect(maxFeeOf(gas, 0n)).toBe(0n)
})

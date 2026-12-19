import { expect, it } from 'vitest'
import { parseGasEstimate, parseGasPrice } from '@/entities/transfer/model/bundlerAnswers.ts'

const TIER = { maxFeePerGas: '0xb2d05e00', maxPriorityFeePerGas: '0x3b9aca00' }

it('reads the fast fee tier as numbers', () => {
  const price = parseGasPrice({ slow: TIER, standard: TIER, fast: TIER })

  expect(price).toEqual({ maxFeePerGas: 3_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n })
})

it('refuses a gas price answer without a fast tier', () => {
  expect(parseGasPrice({ slow: TIER, standard: TIER })).toBeUndefined()
})

it('reads the three gas limits of an estimate', () => {
  const estimate = parseGasEstimate({
    callGasLimit: '0x1d4c0',
    verificationGasLimit: '0x927c0',
    preVerificationGas: '0xea60',
  })

  expect(estimate).toEqual({
    callGasLimit: 120_000n,
    verificationGasLimit: 600_000n,
    preVerificationGas: 60_000n,
  })
})

it.each([
  ['a missing limit', { callGasLimit: '0x1', verificationGasLimit: '0x1' }],
  [
    'a limit that is not hex',
    { callGasLimit: '1', verificationGasLimit: '0x1', preVerificationGas: '0x1' },
  ],
  [
    'a number instead of hex',
    { callGasLimit: 1, verificationGasLimit: '0x1', preVerificationGas: '0x1' },
  ],
])('refuses an estimate with %s', (_, answer) => {
  expect(parseGasEstimate(answer)).toBeUndefined()
})

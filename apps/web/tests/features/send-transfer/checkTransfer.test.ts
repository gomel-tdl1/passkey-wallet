import { describe, expect, it } from 'vitest'
import {
  checkAffordable,
  checkRecipient,
  parseAmount,
} from '@/features/send-transfer/model/checkTransfer.ts'

const RECIPIENT = `0x${'11'.repeat(20)}`
const ETH = 1_000_000_000_000_000_000n

describe('checkRecipient', () => {
  it('accepts an address', () => {
    expect(checkRecipient(RECIPIENT)).toEqual({ ok: true, address: RECIPIENT })
  })

  it('refuses the zero address', () => {
    const zero = `0x${'00'.repeat(20)}`
    expect(checkRecipient(zero)).toEqual({
      ok: false,
      message: 'Enter a recipient other than the zero address.',
    })
  })

  it.each(['', '0x1234', 'not an address'])('refuses %j', (text) => {
    expect(checkRecipient(text)).toEqual({
      ok: false,
      message: 'Enter a valid Ethereum address.',
    })
  })
})

describe('parseAmount', () => {
  it('reads an amount in ETH as wei', () => {
    expect(parseAmount('0.5')).toEqual({ ok: true, wei: 500_000_000_000_000_000n })
  })

  it('accepts the 18th decimal place', () => {
    expect(parseAmount('0.000000000000000001')).toEqual({ ok: true, wei: 1n })
  })

  it.each(['0', '0.0', '-1', '1e3', 'abc', '', '0.0000000000000000001'])('refuses %j', (text) => {
    expect(parseAmount(text).ok).toBe(false)
  })

  it('refuses more than 18 decimal places with a clear message', () => {
    expect(parseAmount('0.0000000000000000001')).toEqual({
      ok: false,
      message: 'Enter an amount in ETH, with at most 18 decimal places.',
    })
  })
})

describe('checkAffordable', () => {
  it('passes when the amount and the most the fee can cost fit the balance exactly', () => {
    expect(checkAffordable({ balance: ETH, amount: ETH - 1n, maxFee: 1n })).toEqual({ ok: true })
  })

  it('explains the shortfall with the numbers when one wei is missing', () => {
    const result = checkAffordable({
      balance: 5_000_000_000_000_000n,
      amount: 10_000_000_000_000_000n,
      maxFee: 2_340_000_000_000_000n,
    })

    expect(result).toEqual({
      ok: false,
      message:
        'Not enough ETH. This transfer needs up to 0.01234 ETH (0.01 ETH plus the network fee of up to 0.00234 ETH), and the wallet has 0.005 ETH.',
    })
  })
})

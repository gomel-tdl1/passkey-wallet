import { expect, it } from 'vitest'
import { isFinalStatus, parseTransferView } from '@/entities/transfer/model/transferView.ts'

const HASH = `0x${'ab'.repeat(32)}` as const
const TX_HASH = `0x${'cd'.repeat(32)}` as const

it('reads a pending transfer', () => {
  expect(parseTransferView({ hash: HASH, status: 'pending' })).toEqual({
    hash: HASH,
    status: 'pending',
  })
})

it('reads a succeeded transfer with its transaction and Etherscan link', () => {
  const view = parseTransferView({
    hash: HASH,
    status: 'succeeded',
    transactionHash: TX_HASH,
    etherscanUrl: `https://sepolia.etherscan.io/tx/${TX_HASH}`,
  })

  expect(view?.etherscanUrl).toBe(`https://sepolia.etherscan.io/tx/${TX_HASH}`)
})

it('refuses a status that the API does not send', () => {
  expect(parseTransferView({ hash: HASH, status: 'sent' })).toBeUndefined()
})

it('refuses a transaction hash that is not 32 bytes', () => {
  expect(
    parseTransferView({ hash: HASH, status: 'succeeded', transactionHash: '0x1234' }),
  ).toBeUndefined()
})

it('treats succeeded and failed as final, and pending as open', () => {
  expect(isFinalStatus({ hash: HASH, status: 'succeeded' })).toBe(true)
  expect(isFinalStatus({ hash: HASH, status: 'failed' })).toBe(true)
  expect(isFinalStatus({ hash: HASH, status: 'pending' })).toBe(false)
  expect(isFinalStatus(undefined)).toBe(false)
})

import { describe, expect, it } from 'vitest'
import { parseWalletRecord } from '../src/wallet.ts'

const record = {
  passkeyId: 'passkey-1',
  publicKeyX: `0x${'11'.repeat(32)}`,
  publicKeyY: `0x${'22'.repeat(32)}`,
  address: `0x${'ab'.repeat(20)}`,
}

describe('parseWalletRecord', () => {
  it('accepts a wallet record with 32-byte keys and a 20-byte address', () => {
    expect(parseWalletRecord(record)).toEqual(record)
  })

  it('refuses a public key that is not 32 bytes', () => {
    expect(parseWalletRecord({ ...record, publicKeyX: '0x1234' })).toBeUndefined()
  })

  it('refuses an address that is not 20 bytes', () => {
    expect(parseWalletRecord({ ...record, address: '0x1234' })).toBeUndefined()
  })

  it('refuses a value without a passkey ID, and a value that is not an object', () => {
    const { passkeyId: _missing, ...withoutId } = record

    expect(parseWalletRecord(withoutId)).toBeUndefined()
    expect(parseWalletRecord('0x1234')).toBeUndefined()
    expect(parseWalletRecord(null)).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import type { Database } from '../../src/db/client.ts'
import {
  findFailedWithoutReceipt,
  findOpenTransfer,
  findTransfer,
  insertPendingTransfer,
  markFailed,
  markLateReverted,
  markLateSucceeded,
  markSucceeded,
} from '../../src/db/transfers.ts'
import { saveWallet } from '../../src/db/wallets.ts'
import { createTestDatabase } from '../helpers/database.ts'
import { pgCode, pgConstraint, rejectionOf } from '../helpers/postgres.ts'

const sender = `0x${'ab'.repeat(20)}`
const x = `0x${'11'.repeat(32)}`
const y = `0x${'22'.repeat(32)}`
const hashOne = `0x${'01'.repeat(32)}`
const hashTwo = `0x${'02'.repeat(32)}`
const transactionHash = `0x${'cc'.repeat(32)}`
const operation = { sender, nonce: '0x0', callData: '0x1234', signature: '0x' }

async function databaseWithWallet() {
  const db = await createTestDatabase()
  await saveWallet(db, { passkeyId: 'passkey-1', publicKeyX: x, publicKeyY: y, address: sender })
  return db
}

// Saves a pending transfer of the test wallet.
function savePending(db: Database, hash: string, nonce = 0n) {
  return insertPendingTransfer(db, { hash, sender, nonce, operation })
}

describe('transfers', () => {
  it('saves a pending transfer and reads it back, with the nonce as a decimal string', async () => {
    const db = await databaseWithWallet()

    const saved = await savePending(db, hashOne, 7n)
    expect(saved.status).toBe('pending')

    const found = await findTransfer(db, hashOne)
    expect(found?.hash).toBe(hashOne)
    expect(found?.sender).toBe(sender)
    expect(found?.nonce).toBe('7')
    expect(found?.operation).toEqual(operation)
    expect(found?.status).toBe('pending')
    expect(found?.transactionHash).toBeNull()
    expect(found?.failureReason).toBeNull()
    expect(found?.createdAt).toBeInstanceOf(Date)
    expect(found?.updatedAt).toBeInstanceOf(Date)
    expect((await findOpenTransfer(db, sender))?.hash).toBe(hashOne)
  })

  it('returns undefined for an unknown hash and no open transfer for a wallet without one', async () => {
    const db = await databaseWithWallet()

    expect(await findTransfer(db, hashOne)).toBeUndefined()
    expect(await findOpenTransfer(db, sender)).toBeUndefined()
  })

  it('allows only one pending transfer per sender, and names the partial index that refused the second', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)

    const error = await rejectionOf(savePending(db, hashTwo))

    expect(pgCode(error)).toBe('23505')
    expect(pgConstraint(error)).toBe('transfers_one_open_per_sender')
    expect(await findTransfer(db, hashTwo)).toBeUndefined()
  })

  it('refuses a second row with the same hash on the primary key', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'refused')

    const error = await rejectionOf(savePending(db, hashOne))

    expect(pgCode(error)).toBe('23505')
    expect(pgConstraint(error)).toBe('transfers_pkey')
  })

  it('allows a new pending transfer for the same sender after the open one failed', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)

    const failed = await markFailed(db, hashOne, 'The bundler refused it')
    expect(failed?.status).toBe('failed')
    expect(failed?.failureReason).toBe('The bundler refused it')
    expect(await findOpenTransfer(db, sender)).toBeUndefined()

    const next = await savePending(db, hashTwo)
    expect(next.status).toBe('pending')
    expect((await findOpenTransfer(db, sender))?.hash).toBe(hashTwo)
  })

  it('marks a pending transfer succeeded with its transaction hash', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)

    const succeeded = await markSucceeded(db, hashOne, transactionHash)

    expect(succeeded?.status).toBe('succeeded')
    expect(succeeded?.transactionHash).toBe(transactionHash)
    expect((await findTransfer(db, hashOne))?.status).toBe('succeeded')
  })

  it('changes nothing when markSucceeded is called on a failed transfer', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'refused')

    const result = await markSucceeded(db, hashOne, transactionHash)

    expect(result).toBeUndefined()
    const found = await findTransfer(db, hashOne)
    expect(found?.status).toBe('failed')
    expect(found?.transactionHash).toBeNull()
  })

  it('changes nothing when markFailed is called on a succeeded transfer', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markSucceeded(db, hashOne, transactionHash)

    const result = await markFailed(db, hashOne, 'late refusal')

    expect(result).toBeUndefined()
    expect((await findTransfer(db, hashOne))?.status).toBe('succeeded')
  })

  it('refuses a sender that is not a saved wallet', async () => {
    const db = await createTestDatabase()

    const error = await rejectionOf(savePending(db, hashOne))

    expect(pgCode(error)).toBe('23503')
    expect(pgConstraint(error)).toBe('transfers_sender_wallets_address_fk')
  })

  it('turns a failed transfer without a transaction hash into succeeded when its receipt arrives late', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'The bundler refused it')

    const late = await markLateSucceeded(db, hashOne, transactionHash)

    expect(late?.status).toBe('succeeded')
    expect(late?.transactionHash).toBe(transactionHash)
    expect(late?.failureReason).toBeNull()
  })

  it('never changes a failed transfer that already has a transaction hash, for a late success', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'The transfer was executed but reverted', transactionHash)

    const result = await markLateSucceeded(db, hashOne, `0x${'dd'.repeat(32)}`)

    expect(result).toBeUndefined()
    const found = await findTransfer(db, hashOne)
    expect(found?.status).toBe('failed')
    expect(found?.transactionHash).toBe(transactionHash)
  })

  it('changes nothing for a late success on a pending transfer', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)

    expect(await markLateSucceeded(db, hashOne, transactionHash)).toBeUndefined()
    expect((await findTransfer(db, hashOne))?.status).toBe('pending')
  })

  it('records a late revert on a failed transfer without a transaction hash, and keeps it failed', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'The bundler refused it')

    const late = await markLateReverted(
      db,
      hashOne,
      transactionHash,
      'The transfer was executed but reverted',
    )

    expect(late?.status).toBe('failed')
    expect(late?.transactionHash).toBe(transactionHash)
    expect(late?.failureReason).toBe('The transfer was executed but reverted')
  })

  it('never changes a failed transfer that already has a transaction hash, for a late revert', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'first reason', transactionHash)

    const result = await markLateReverted(db, hashOne, `0x${'dd'.repeat(32)}`, 'second reason')

    expect(result).toBeUndefined()
    const found = await findTransfer(db, hashOne)
    expect(found?.transactionHash).toBe(transactionHash)
    expect(found?.failureReason).toBe('first reason')
  })

  it('lists only the failed transfers of one sender that have no transaction hash', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)
    await markFailed(db, hashOne, 'refused')
    await savePending(db, hashTwo, 1n)
    await markFailed(db, hashTwo, 'reverted', transactionHash)

    const listed = await findFailedWithoutReceipt(db, sender)

    expect(listed.map((row) => row.hash)).toEqual([hashOne])
  })

  it('leaves a pending transfer unchanged when a late revert is recorded on it', async () => {
    const db = await databaseWithWallet()
    await savePending(db, hashOne)

    const result = await markLateReverted(db, hashOne, transactionHash, 'reverted')

    expect(result).toBeUndefined()
    const found = await findTransfer(db, hashOne)
    expect(found?.status).toBe('pending')
    expect(found?.transactionHash).toBeNull()
    expect(found?.failureReason).toBeNull()
  })
})

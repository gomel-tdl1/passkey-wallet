import { describe, expect, it } from 'vitest'
import {
  findOpenTransfer,
  findTransfer,
  insertPendingTransfer,
  markFailed,
  markSucceeded,
} from '../../src/db/transfers.ts'
import { saveWallet } from '../../src/db/wallets.ts'
import { createTestDatabase } from '../helpers/database.ts'

const sender = `0x${'ab'.repeat(20)}`
const x = `0x${'11'.repeat(32)}`
const y = `0x${'22'.repeat(32)}`
const hashOne = `0x${'01'.repeat(32)}`
const hashTwo = `0x${'02'.repeat(32)}`
const transactionHash = `0x${'cc'.repeat(32)}`
const operation = { sender, nonce: '0x0', callData: '0x1234', signature: '0x' }

// Postgres error codes: 23505 unique violation, 23503 foreign key violation. Drizzle may wrap the
// driver error, so the code can be on the error itself or on its cause.
function pgCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } }
  return e.code ?? e.cause?.code
}

// The name of the violated constraint, so each test proves its own rule.
function pgConstraint(error: unknown): string | undefined {
  const e = error as { constraint?: string; cause?: { constraint?: string } }
  return e.constraint ?? e.cause?.constraint
}

async function databaseWithWallet() {
  const db = await createTestDatabase()
  await saveWallet(db, { passkeyId: 'passkey-1', publicKeyX: x, publicKeyY: y, address: sender })
  return db
}

describe('transfers', () => {
  it('saves a pending transfer and reads it back, with the nonce as a decimal string', async () => {
    const db = await databaseWithWallet()

    const saved = await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 7n, operation })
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
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })

    const error = await insertPendingTransfer(db, {
      hash: hashTwo,
      sender,
      nonce: 0n,
      operation,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23505')
    expect(pgConstraint(error)).toBe('transfers_one_open_per_sender')
    expect(await findTransfer(db, hashTwo)).toBeUndefined()
  })

  it('refuses a second row with the same hash on the primary key', async () => {
    const db = await databaseWithWallet()
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })
    await markFailed(db, hashOne, 'refused')

    const error = await insertPendingTransfer(db, {
      hash: hashOne,
      sender,
      nonce: 0n,
      operation,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23505')
    expect(pgConstraint(error)).toBe('transfers_pkey')
  })

  it('allows a new pending transfer for the same sender after the open one failed', async () => {
    const db = await databaseWithWallet()
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })

    const failed = await markFailed(db, hashOne, 'The bundler refused it')
    expect(failed?.status).toBe('failed')
    expect(failed?.failureReason).toBe('The bundler refused it')
    expect(await findOpenTransfer(db, sender)).toBeUndefined()

    const next = await insertPendingTransfer(db, { hash: hashTwo, sender, nonce: 0n, operation })
    expect(next.status).toBe('pending')
    expect((await findOpenTransfer(db, sender))?.hash).toBe(hashTwo)
  })

  it('marks a pending transfer succeeded with its transaction hash', async () => {
    const db = await databaseWithWallet()
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })

    const succeeded = await markSucceeded(db, hashOne, transactionHash)

    expect(succeeded?.status).toBe('succeeded')
    expect(succeeded?.transactionHash).toBe(transactionHash)
    expect((await findTransfer(db, hashOne))?.status).toBe('succeeded')
  })

  it('changes nothing when markSucceeded is called on a failed transfer', async () => {
    const db = await databaseWithWallet()
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })
    await markFailed(db, hashOne, 'refused')

    const result = await markSucceeded(db, hashOne, transactionHash)

    expect(result).toBeUndefined()
    const found = await findTransfer(db, hashOne)
    expect(found?.status).toBe('failed')
    expect(found?.transactionHash).toBeNull()
  })

  it('changes nothing when markFailed is called on a succeeded transfer', async () => {
    const db = await databaseWithWallet()
    await insertPendingTransfer(db, { hash: hashOne, sender, nonce: 0n, operation })
    await markSucceeded(db, hashOne, transactionHash)

    const result = await markFailed(db, hashOne, 'late refusal')

    expect(result).toBeUndefined()
    expect((await findTransfer(db, hashOne))?.status).toBe('succeeded')
  })

  it('refuses a sender that is not a saved wallet', async () => {
    const db = await createTestDatabase()

    const error = await insertPendingTransfer(db, {
      hash: hashOne,
      sender,
      nonce: 0n,
      operation,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23503')
    expect(pgConstraint(error)).toBe('transfers_sender_wallets_address_fk')
  })
})

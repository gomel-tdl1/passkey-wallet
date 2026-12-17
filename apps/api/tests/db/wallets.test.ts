import { describe, expect, it } from 'vitest'
import { findWallet, saveWallet } from '../../src/db/wallets.ts'
import { createTestDatabase } from '../helpers/database.ts'

const x = '0x' + '11'.repeat(32)
const y = '0x' + '22'.repeat(32)
const address = '0x' + 'ab'.repeat(20)

// Postgres error codes: 23505 unique violation, 23514 check violation. Drizzle may wrap the
// driver error, so the code can be on the error itself or on its cause.
function pgCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } }
  return e.code ?? e.cause?.code
}

describe('wallets', () => {
  it('saves a wallet and reads it back', async () => {
    const db = await createTestDatabase()

    const result = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address,
    })
    expect(result.saved).toBe(true)
    expect(result.wallet.passkeyId).toBe('passkey-1')

    const found = await findWallet(db, 'passkey-1')
    expect(found?.passkeyId).toBe('passkey-1')
    expect(found?.publicKeyX).toBe(x)
    expect(found?.publicKeyY).toBe(y)
    expect(found?.address).toBe(address)
    expect(found?.createdAt).toBeInstanceOf(Date)
  })

  it('never overwrites a saved passkey ID', async () => {
    const db = await createTestDatabase()
    const original = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address,
    })

    const second = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: '0x' + '33'.repeat(32),
      publicKeyY: '0x' + '44'.repeat(32),
      address: '0x' + 'cd'.repeat(20),
    })

    expect(second.saved).toBe(false)
    expect(second.wallet.publicKeyX).toBe(x)
    expect(second.wallet.publicKeyY).toBe(y)
    expect(second.wallet.address).toBe(address)
    expect(second.wallet.createdAt).toEqual(original.wallet.createdAt)

    const found = await findWallet(db, 'passkey-1')
    expect(found?.publicKeyX).toBe(x)
    expect(found?.address).toBe(address)
  })

  it('refuses a second passkey ID with the same address', async () => {
    const db = await createTestDatabase()
    await saveWallet(db, { passkeyId: 'passkey-1', publicKeyX: x, publicKeyY: y, address })

    const error = await saveWallet(db, {
      passkeyId: 'passkey-2',
      publicKeyX: x,
      publicKeyY: y,
      address,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23505')
  })

  it('treats the address case-insensitively', async () => {
    const db = await createTestDatabase()
    const first = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address: '0x' + 'AB'.repeat(20),
    })
    expect(first.wallet.address).toBe(address)

    const error = await saveWallet(db, {
      passkeyId: 'passkey-2',
      publicKeyX: x,
      publicKeyY: y,
      address: '0x' + 'AB'.repeat(20),
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23505')
  })

  it('rejects a public key that is not 32 bytes of hex', async () => {
    const db = await createTestDatabase()

    const error = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: '0x1234',
      publicKeyY: y,
      address,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23514')
  })

  it('returns undefined for an unknown passkey ID', async () => {
    const db = await createTestDatabase()

    expect(await findWallet(db, 'nobody')).toBeUndefined()
  })

  it('creates the wallets table with the expected columns', async () => {
    const db = await createTestDatabase()

    // Type-only cast: Database uses the base Drizzle result type, so execute() is typed unknown.
    const result = (await db.execute<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_name = 'wallets' order by ordinal_position`,
    )) as unknown as { rows: { column_name: string }[] }
    const columns = result.rows.map((row) => row.column_name)

    expect(columns).toEqual(['passkey_id', 'public_key_x', 'public_key_y', 'address', 'created_at'])
  })
})

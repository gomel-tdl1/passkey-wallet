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

// The name of the violated constraint, so each test proves its own rule.
function pgConstraint(error: unknown): string | undefined {
  const e = error as { constraint?: string; cause?: { constraint?: string } }
  return e.constraint ?? e.cause?.constraint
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

  it('rejects a public key X that is not 32 bytes of hex', async () => {
    const db = await createTestDatabase()

    const error = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: '0x1234',
      publicKeyY: y,
      address,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23514')
    expect(pgConstraint(error)).toBe('public_key_x_format')
  })

  it('rejects a public key Y that is not 32 bytes of hex', async () => {
    const db = await createTestDatabase()

    const error = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: '0x1234',
      address,
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23514')
    expect(pgConstraint(error)).toBe('public_key_y_format')
  })

  it('rejects an address that is not 20 bytes of hex', async () => {
    const db = await createTestDatabase()

    const error = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address: '0x1234',
    }).catch((e: unknown) => e)

    expect(pgCode(error)).toBe('23514')
    expect(pgConstraint(error)).toBe('address_format')
  })

  it('saves upper-case public keys in lower case', async () => {
    const db = await createTestDatabase()

    const result = await saveWallet(db, {
      passkeyId: 'passkey-1',
      publicKeyX: '0x' + 'AA'.repeat(32),
      publicKeyY: '0x' + 'BB'.repeat(32),
      address,
    })

    expect(result.wallet.publicKeyX).toBe('0x' + 'aa'.repeat(32))
    expect(result.wallet.publicKeyY).toBe('0x' + 'bb'.repeat(32))

    const found = await findWallet(db, 'passkey-1')
    expect(found?.publicKeyX).toBe('0x' + 'aa'.repeat(32))
    expect(found?.publicKeyY).toBe('0x' + 'bb'.repeat(32))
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

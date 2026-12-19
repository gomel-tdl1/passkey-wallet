import { eq } from 'drizzle-orm'
import { AT_MOST_ONE_ROW, type Database } from './client.ts'
import { type Wallet, wallets } from './schema.ts'

export type WalletInput = {
  passkeyId: string
  publicKeyX: string
  publicKeyY: string
  address: string
}

// Saves a wallet unless the passkey ID is already saved. A saved row is never updated.
// Other errors (an address already used by another passkey, a bad key format) are not caught.
export async function saveWallet(
  db: Database,
  wallet: WalletInput,
): Promise<{ saved: boolean; wallet: Wallet }> {
  // Hex is case-insensitive, so store one form. The same address then always matches.
  const [inserted] = await db
    .insert(wallets)
    .values({
      passkeyId: wallet.passkeyId,
      publicKeyX: wallet.publicKeyX.toLowerCase(),
      publicKeyY: wallet.publicKeyY.toLowerCase(),
      address: wallet.address.toLowerCase(),
    })
    .onConflictDoNothing({ target: wallets.passkeyId })
    .returning()

  if (inserted) return { saved: true, wallet: inserted }

  const existing = await findWallet(db, wallet.passkeyId)
  if (!existing) throw new Error(`Wallet ${wallet.passkeyId} conflicted but was not found`)
  return { saved: false, wallet: existing }
}

export async function findWallet(db: Database, passkeyId: string): Promise<Wallet | undefined> {
  const [row] = await db
    .select()
    .from(wallets)
    .where(eq(wallets.passkeyId, passkeyId))
    .limit(AT_MOST_ONE_ROW)
  return row
}

// Finds the wallet with this address. Addresses are stored in lower case.
export async function findWalletByAddress(
  db: Database,
  address: string,
): Promise<Wallet | undefined> {
  const [row] = await db
    .select()
    .from(wallets)
    .where(eq(wallets.address, address.toLowerCase()))
    .limit(AT_MOST_ONE_ROW)
  return row
}

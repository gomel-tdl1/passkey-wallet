import { and, eq, isNull } from 'drizzle-orm'
import type { Database } from './client.ts'
import { type StoredOperation, type Transfer, transfers } from './schema.ts'

export type PendingTransferInput = {
  hash: string
  sender: string
  nonce: bigint
  operation: StoredOperation
}

// Saves a transfer as pending. The database refuses it if the hash is saved already, or if the
// sender has another pending transfer. Those errors are not caught here.
export async function insertPendingTransfer(
  db: Database,
  input: PendingTransferInput,
): Promise<Transfer> {
  const [row] = await db
    .insert(transfers)
    .values({
      hash: input.hash,
      sender: input.sender.toLowerCase(),
      nonce: input.nonce.toString(),
      operation: input.operation,
      status: 'pending',
    })
    .returning()
  if (!row) throw new Error(`Transfer ${input.hash} was not saved`)
  return row
}

export async function findTransfer(db: Database, hash: string): Promise<Transfer | undefined> {
  const [row] = await db.select().from(transfers).where(eq(transfers.hash, hash)).limit(1)
  return row
}

export async function findOpenTransfer(
  db: Database,
  sender: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .select()
    .from(transfers)
    .where(and(eq(transfers.sender, sender.toLowerCase()), eq(transfers.status, 'pending')))
    .limit(1)
  return row
}

// Only a pending transfer changes. A transfer that already has a final status is left alone,
// and undefined is returned for it.
export async function markSucceeded(
  db: Database,
  hash: string,
  transactionHash: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .update(transfers)
    .set({ status: 'succeeded', transactionHash, updatedAt: new Date() })
    .where(and(eq(transfers.hash, hash), eq(transfers.status, 'pending')))
    .returning()
  return row
}

// Marks a pending transfer failed. The transaction hash is kept when the transfer was executed
// and reverted, and is left empty when the bundler refused it.
export async function markFailed(
  db: Database,
  hash: string,
  reason: string,
  transactionHash?: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .update(transfers)
    .set({
      status: 'failed',
      failureReason: reason,
      transactionHash: transactionHash ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(transfers.hash, hash), eq(transfers.status, 'pending')))
    .returning()
  return row
}

// Failed transfers of one wallet that have no transaction hash. A receipt may still exist for them.
export async function findFailedWithoutReceipt(db: Database, sender: string): Promise<Transfer[]> {
  return db
    .select()
    .from(transfers)
    .where(
      and(
        eq(transfers.sender, sender.toLowerCase()),
        eq(transfers.status, 'failed'),
        isNull(transfers.transactionHash),
      ),
    )
}

// The one change allowed to a failed transfer: its receipt arrives late and says it succeeded. Only
// a failed transfer without a transaction hash changes. Any other row is left alone.
export async function markLateSucceeded(
  db: Database,
  hash: string,
  transactionHash: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .update(transfers)
    .set({ status: 'succeeded', transactionHash, failureReason: null, updatedAt: new Date() })
    .where(
      and(
        eq(transfers.hash, hash),
        eq(transfers.status, 'failed'),
        isNull(transfers.transactionHash),
      ),
    )
    .returning()
  return row
}

// A late receipt that says the transfer was executed and reverted. The failed transfer gets its
// transaction hash. Only a failed transfer without a transaction hash changes.
export async function markLateReverted(
  db: Database,
  hash: string,
  transactionHash: string,
  reason: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .update(transfers)
    .set({ transactionHash, failureReason: reason, updatedAt: new Date() })
    .where(
      and(
        eq(transfers.hash, hash),
        eq(transfers.status, 'failed'),
        isNull(transfers.transactionHash),
      ),
    )
    .returning()
  return row
}

// Saves a transfer that was refused without being sent, because an earlier transfer of the wallet
// went through. It is failed, with no transaction hash, so it can never be sent later.
export async function insertRefusedTransfer(
  db: Database,
  input: PendingTransferInput & { reason: string },
): Promise<Transfer> {
  const [row] = await db
    .insert(transfers)
    .values({
      hash: input.hash,
      sender: input.sender.toLowerCase(),
      nonce: input.nonce.toString(),
      operation: input.operation,
      status: 'failed',
      failureReason: input.reason,
    })
    .returning()
  if (!row) throw new Error(`Transfer ${input.hash} was not saved`)
  return row
}

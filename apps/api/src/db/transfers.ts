import { and, eq, isNull, type SQL } from 'drizzle-orm'
import { AT_MOST_ONE_ROW, type Database } from './client.ts'
import { type StoredOperation, type Transfer, transfers } from './schema.ts'

export type PendingTransferInput = {
  hash: string
  sender: string
  nonce: bigint
  operation: StoredOperation
}

type NewTransfer = typeof transfers.$inferInsert
type TransferChanges = Partial<NewTransfer>

// Drizzle types and() as SQL | undefined, because and() with no conditions gives undefined, and a
// missing WHERE would match every row. This always gets at least one condition, so it is never empty.
function allOf(first: SQL, ...rest: SQL[]): SQL {
  const condition = and(first, ...rest)
  if (!condition) throw new Error('A transfer condition must not be empty')
  return condition
}

// Addresses are stored in lower case, so the same wallet always matches.
function ofSender(sender: string): SQL {
  return eq(transfers.sender, sender.toLowerCase())
}

function pendingWithHash(hash: string): SQL {
  return allOf(eq(transfers.hash, hash), eq(transfers.status, 'pending'))
}

// A transfer that failed before any receipt was seen. A late receipt may still change it.
function failedWithoutReceipt(...conditions: SQL[]): SQL {
  return allOf(eq(transfers.status, 'failed'), isNull(transfers.transactionHash), ...conditions)
}

async function insertTransfer(
  db: Database,
  input: PendingTransferInput,
  outcome: Pick<NewTransfer, 'status' | 'failureReason'>,
): Promise<Transfer> {
  const [row] = await db
    .insert(transfers)
    .values({
      hash: input.hash,
      sender: input.sender.toLowerCase(),
      nonce: input.nonce.toString(),
      operation: input.operation,
      ...outcome,
    })
    .returning()
  if (!row) throw new Error(`Transfer ${input.hash} was not saved`)
  return row
}

// Changes only the rows that match. Undefined when none matched, so a final status is never
// overwritten by mistake. The condition is required, so no call can change every row.
async function updateTransfer(
  db: Database,
  where: SQL,
  changes: TransferChanges,
): Promise<Transfer | undefined> {
  const [row] = await db
    .update(transfers)
    .set({ ...changes, updatedAt: new Date() })
    .where(where)
    .returning()
  return row
}

// Saves a transfer as pending. The database refuses it if the hash is saved already, or if the
// sender has another pending transfer. Those errors are not caught here.
export async function insertPendingTransfer(
  db: Database,
  input: PendingTransferInput,
): Promise<Transfer> {
  return insertTransfer(db, input, { status: 'pending' })
}

export async function findTransfer(db: Database, hash: string): Promise<Transfer | undefined> {
  const [row] = await db
    .select()
    .from(transfers)
    .where(eq(transfers.hash, hash))
    .limit(AT_MOST_ONE_ROW)
  return row
}

export async function findOpenTransfer(
  db: Database,
  sender: string,
): Promise<Transfer | undefined> {
  const [row] = await db
    .select()
    .from(transfers)
    .where(allOf(ofSender(sender), eq(transfers.status, 'pending')))
    .limit(AT_MOST_ONE_ROW)
  return row
}

// Only a pending transfer changes. A transfer that already has a final status is left alone,
// and undefined is returned for it.
export async function markSucceeded(
  db: Database,
  hash: string,
  transactionHash: string,
): Promise<Transfer | undefined> {
  return updateTransfer(db, pendingWithHash(hash), { status: 'succeeded', transactionHash })
}

// Marks a pending transfer failed. The transaction hash is kept when the transfer was executed
// and reverted, and is left empty when the bundler refused it.
export async function markFailed(
  db: Database,
  hash: string,
  reason: string,
  transactionHash?: string,
): Promise<Transfer | undefined> {
  return updateTransfer(db, pendingWithHash(hash), {
    status: 'failed',
    failureReason: reason,
    transactionHash: transactionHash ?? null,
  })
}

// Failed transfers of one wallet that have no transaction hash. A receipt may still exist for them.
export async function findFailedWithoutReceipt(db: Database, sender: string): Promise<Transfer[]> {
  return db
    .select()
    .from(transfers)
    .where(failedWithoutReceipt(ofSender(sender)))
}

// The one change allowed to a failed transfer: its receipt arrives late and says it succeeded. Only
// a failed transfer without a transaction hash changes. Any other row is left alone.
export async function markLateSucceeded(
  db: Database,
  hash: string,
  transactionHash: string,
): Promise<Transfer | undefined> {
  return updateTransfer(db, failedWithoutReceipt(eq(transfers.hash, hash)), {
    status: 'succeeded',
    transactionHash,
    failureReason: null,
  })
}

// A late receipt that says the transfer was executed and reverted. The failed transfer gets its
// transaction hash. Only a failed transfer without a transaction hash changes.
export async function markLateReverted(
  db: Database,
  hash: string,
  transactionHash: string,
  reason: string,
): Promise<Transfer | undefined> {
  return updateTransfer(db, failedWithoutReceipt(eq(transfers.hash, hash)), {
    transactionHash,
    failureReason: reason,
  })
}

// Saves a transfer that was refused without being sent, because an earlier transfer of the wallet
// went through. It is failed, with no transaction hash, so it can never be sent later.
export async function insertRefusedTransfer(
  db: Database,
  input: PendingTransferInput & { reason: string },
): Promise<Transfer> {
  return insertTransfer(db, input, { status: 'failed', failureReason: input.reason })
}

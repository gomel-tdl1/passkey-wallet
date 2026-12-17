import { sql } from 'drizzle-orm'
import {
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

// One row per passkey. The public key and address are public; none of them can move funds.
export const wallets = pgTable(
  'wallets',
  {
    passkeyId: text('passkey_id').primaryKey(),
    publicKeyX: text('public_key_x').notNull(),
    publicKeyY: text('public_key_y').notNull(),
    address: text('address').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('public_key_x_format', sql`${table.publicKeyX} ~ '^0x[0-9a-f]{64}$'`),
    check('public_key_y_format', sql`${table.publicKeyY} ~ '^0x[0-9a-f]{64}$'`),
    check('address_format', sql`${table.address} ~ '^0x[0-9a-f]{40}$'`),
  ],
)

// The signed operation in JSON-RPC hex form, as the API received it after validation.
export type StoredOperation = Record<string, string | undefined>

// One row per transfer, keyed by its operation hash. A transfer is saved before it is sent.
export const transfers = pgTable(
  'transfers',
  {
    hash: text('hash').primaryKey(),
    sender: text('sender')
      .notNull()
      .references(() => wallets.address),
    nonce: text('nonce').notNull(),
    operation: jsonb('operation').$type<StoredOperation>().notNull(),
    status: text('status').notNull(),
    transactionHash: text('transaction_hash'),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('hash_format', sql`${table.hash} ~ '^0x[0-9a-f]{64}$'`),
    check('status_values', sql`${table.status} in ('pending', 'succeeded', 'failed')`),
    check(
      'transaction_hash_format',
      sql`${table.transactionHash} is null or ${table.transactionHash} ~ '^0x[0-9a-f]{64}$'`,
    ),
    // The database allows at most one open transfer per wallet, even when two requests race.
    uniqueIndex('transfers_one_open_per_sender')
      .on(table.sender)
      .where(sql`${table.status} = 'pending'`),
  ],
)

export type Wallet = typeof wallets.$inferSelect
export type NewWallet = typeof wallets.$inferInsert
export type Transfer = typeof transfers.$inferSelect

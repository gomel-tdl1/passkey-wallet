import { sql } from 'drizzle-orm'
import { check, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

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

export type Wallet = typeof wallets.$inferSelect
export type NewWallet = typeof wallets.$inferInsert

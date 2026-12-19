import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { type Database, MIGRATIONS_FOLDER } from '../../src/db/client.ts'
import * as schema from '../../src/db/schema.ts'

// A fresh in-memory Postgres with the migrations applied. Each test gets its own.
export async function createTestDatabase(): Promise<Database> {
  const client = new PGlite()
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  return db
}

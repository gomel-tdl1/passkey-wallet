import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import pg from 'pg'
import * as schema from './schema.ts'

// Both drivers (node-postgres here, PGlite in tests) fit this type.
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>

export function connectDatabase(url: string): Database {
  const pool = new pg.Pool({ connectionString: url })
  return drizzle({ client: pool, schema })
}

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url))

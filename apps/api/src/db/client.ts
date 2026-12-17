import { fileURLToPath } from 'node:url'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import pg from 'pg'
import * as schema from './schema.ts'

// Both drivers (node-postgres here, PGlite in tests) fit this type.
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>

export function connectDatabase(url: string): NodePgDatabase<typeof schema> & { $client: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url })
  // An idle client can lose its connection. Without a listener, Node would crash the process.
  pool.on('error', (error) => console.error('Postgres pool error:', error.message))
  return drizzle({ client: pool, schema })
}

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url))

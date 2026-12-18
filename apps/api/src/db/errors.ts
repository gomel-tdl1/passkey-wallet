// Postgres error code for a violated unique constraint or primary key.
const UNIQUE_VIOLATION = '23505'

type PostgresError = { code?: string; cause?: { code?: string } }

// Drizzle may wrap the driver error, so the code can be on the error itself or on its cause.
function postgresErrorCode(error: unknown): string | undefined {
  const e = error as PostgresError
  return e.code ?? e.cause?.code
}

export function isUniqueViolation(error: unknown): boolean {
  return postgresErrorCode(error) === UNIQUE_VIOLATION
}

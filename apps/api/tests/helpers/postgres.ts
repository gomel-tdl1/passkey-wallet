// Drizzle may wrap the driver error, so each field can be on the error itself or on its cause.
type PostgresError = {
  code?: string
  constraint?: string
  cause?: { code?: string; constraint?: string }
}

// The Postgres error code, such as 23505 (unique), 23503 (foreign key) or 23514 (check).
export function pgCode(error: unknown): string | undefined {
  const e = error as PostgresError
  return e.code ?? e.cause?.code
}

// The name of the violated constraint, so each test proves its own rule.
export function pgConstraint(error: unknown): string | undefined {
  const e = error as PostgresError
  return e.constraint ?? e.cause?.constraint
}

// What the promise rejected with, so a test can look at the error.
export function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((error: unknown) => error)
}

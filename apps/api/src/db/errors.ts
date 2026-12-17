// Postgres error code 23505: a unique constraint is violated. Drizzle may wrap the driver error,
// so the code can be on the error itself or on its cause.
export function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } }
  return (e.code ?? e.cause?.code) === '23505'
}

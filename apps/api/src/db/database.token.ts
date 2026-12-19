// Injection token for the database connection. Tests replace it with an in-memory database.
export const DATABASE = Symbol('DATABASE')

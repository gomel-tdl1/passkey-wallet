import { z } from 'zod'

// Port 0 would mean 'any free port', so the API's port starts at 1.
const MIN_PORT = 1
const MAX_PORT = 65_535
const DEFAULT_API_PORT = 3001

// The settings the API needs. Values are never printed, only the names of settings that are wrong.
const settingsSchema = z.object({
  DATABASE_URL: z.url(),
  SEPOLIA_RPC_URL: z.url(),
  BUNDLER_URL: z.url(),
  GOPLUS_URL: z.url(),
  API_PORT: z.coerce.number().int().min(MIN_PORT).max(MAX_PORT).default(DEFAULT_API_PORT),
})

export type Config = {
  databaseUrl: string
  sepoliaRpcUrl: string
  bundlerUrl: string
  goplusUrl: string
  apiPort: number
}

// Injection token for Config. Tests replace it so they never read the real environment.
export const CONFIG = Symbol('CONFIG')

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = settingsSchema.safeParse(env)
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    throw new Error(`Invalid settings: ${problems.join('; ')}`)
  }

  return {
    databaseUrl: result.data.DATABASE_URL,
    sepoliaRpcUrl: result.data.SEPOLIA_RPC_URL,
    bundlerUrl: result.data.BUNDLER_URL,
    goplusUrl: result.data.GOPLUS_URL,
    apiPort: result.data.API_PORT,
  }
}

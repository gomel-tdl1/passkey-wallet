import { MS_PER_MINUTE } from './clock.ts'

// Requests allowed per IP address and minute. Creating wallets and sending are stricter, as section 9
// of the system design asks. Scam checks have their own limit (spec 003).
const RATE_LIMIT_WINDOW_MS = MS_PER_MINUTE

export const DEFAULT_REQUESTS_PER_MINUTE = 60
export const WALLET_CREATIONS_PER_MINUTE = 10
export const TRANSFERS_PER_MINUTE = 10
export const BUNDLER_CALLS_PER_MINUTE = 30
// Each check asks GoPlus, so this is stricter than the default (spec 003).
export const SCAM_CHECKS_PER_MINUTE = 30

// The app-wide setting for ThrottlerModule.forRoot.
export const DEFAULT_RATE_LIMIT = {
  name: 'default',
  ttl: RATE_LIMIT_WINDOW_MS,
  limit: DEFAULT_REQUESTS_PER_MINUTE,
}

// A @Throttle() setting that replaces the default limit on one route.
export function perMinute(limit: number) {
  return { default: { limit, ttl: RATE_LIMIT_WINDOW_MS } }
}

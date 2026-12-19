import { QUOTE_MAX_AGE_MS } from './useTransferQuote.ts'

// True while a fee is young enough to sign. The clock is passed in, so the check is plain to read.
export function isQuoteRecent(updatedAt: number, now: number): boolean {
  return now - updatedAt <= QUOTE_MAX_AGE_MS
}

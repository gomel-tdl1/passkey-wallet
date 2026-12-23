import type { Address } from 'viem'
import { ApiError, UnexpectedAnswerError } from '@/shared/api/index.ts'
import { parseScamCheck, type ScamCheck } from '../model/scamCheck.ts'

// The page asks our API, not GoPlus: the API runs every provider and keeps the answers for a while.
export async function fetchScamCheck(address: Address): Promise<ScamCheck> {
  const response = await fetch(`/api/scam-checks/${address}`)
  if (!response.ok) throw new ApiError(response.status)
  // A body that is not JSON gives undefined, which the parser refuses like any other wrong answer.
  const check = parseScamCheck(await response.json().catch(() => undefined))
  if (!check || check.address.toLowerCase() !== address.toLowerCase()) {
    throw new UnexpectedAnswerError()
  }
  return check
}

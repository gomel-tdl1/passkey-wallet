import { skipToken, useQuery } from '@tanstack/react-query'
import type { Hex } from 'viem'
import { getTransfer } from '../api/transfers.ts'
import { isFinalStatus } from './transferView.ts'

// The API's default limit is 60 requests a minute per address. Polling every 3 seconds takes 20 of
// them, and a Sepolia block takes about 12 seconds, so the status rarely changes between polls.
export const TRANSFER_POLL_MS = 3_000

// Reads the status of one transfer by its operation hash until it is final.
export function useTransferStatus(hash: Hex | undefined) {
  return useQuery({
    queryKey: ['transfer', hash],
    queryFn: hash === undefined ? skipToken : () => getTransfer(hash),
    refetchInterval: (query) => (isFinalStatus(query.state.data) ? false : TRANSFER_POLL_MS),
    retry: false,
  })
}

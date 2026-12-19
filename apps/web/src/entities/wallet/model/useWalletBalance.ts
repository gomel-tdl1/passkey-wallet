import { useQuery } from '@tanstack/react-query'
import type { Address } from 'viem'
import { readBalance } from '../api/chainReads.ts'

// One Sepolia block takes about 12 seconds. A faucet drip or an incoming transfer shows within one
// block, and reading faster would only repeat the same answer.
export const BALANCE_REFRESH_MS = 12_000

export function useWalletBalance(address: Address) {
  return useQuery({
    queryKey: ['wallet', address, 'balance'],
    queryFn: () => readBalance(address),
    refetchInterval: BALANCE_REFRESH_MS,
  })
}

import { chain } from '@passkey-wallet/shared'
import { createPublicClient, http } from 'viem'

// Vite puts VITE_SEPOLIA_RPC_URL into the page, so it must name a public endpoint that needs no key.
// When it is not set, viem uses its default endpoint for Sepolia.
const rpcUrl = import.meta.env.VITE_SEPOLIA_RPC_URL || undefined

// The same limits as the API's chain reads: a slow RPC answers within 5 seconds per try, with one
// retry, so a hung endpoint shows a message instead of a spinner for minutes.
const RPC_TIMEOUT_MS = 5_000
const RPC_RETRY_COUNT = 1

// Reads the chain from the visitor's own browser, so these reads never count against the API's limits.
export const publicClient = createPublicClient({
  chain,
  transport: http(rpcUrl, { timeout: RPC_TIMEOUT_MS, retryCount: RPC_RETRY_COUNT }),
})

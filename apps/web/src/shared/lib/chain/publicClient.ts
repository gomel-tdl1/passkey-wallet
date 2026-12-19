import { chain } from '@passkey-wallet/shared'
import { createPublicClient, http } from 'viem'

// Vite puts VITE_SEPOLIA_RPC_URL into the page, so it must name a public endpoint that needs no key.
// When it is not set, viem uses its default endpoint for Sepolia.
const rpcUrl = import.meta.env.VITE_SEPOLIA_RPC_URL || undefined

// Reads the chain from the visitor's own browser, so these reads never count against the API's limits.
export const publicClient = createPublicClient({ chain, transport: http(rpcUrl) })

import type { Address } from 'viem'

// A sample address that no one controls. It lets people try the scam warning on Sepolia (spec 003).
// The API's demo list flags it, and the page offers it with "Try a scammer address".
export const DEMO_SCAM_ADDRESS: Address = '0x5CA1AB1E00000000000000000000000000000000'

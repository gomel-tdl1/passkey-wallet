import { DEMO_SCAM_ADDRESS } from '@passkey-wallet/shared'
import { getAddress } from 'viem'

// The spec writes the demo address in capitals, which is not a valid EIP-55 checksum, so the form
// would refuse it. getAddress gives the same address in its checksum form.
export const DEMO_RECIPIENT = getAddress(DEMO_SCAM_ADDRESS)

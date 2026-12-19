import { ENTRY_POINT_ADDRESS, entryPointAbi, NONCE_KEY } from '@passkey-wallet/shared'
import type { Address } from 'viem'
import { publicClient } from '@/shared/lib/chain/index.ts'

// What eth_getCode answers for an address with no code.
const NO_CODE = '0x'

// The chain's answers come from the visitor's browser. A wrong or old answer cannot move money: the
// API checks the nonce again before it accepts a transfer.
export function readBalance(address: Address): Promise<bigint> {
  return publicClient.getBalance({ address })
}

export function readNonce(sender: Address): Promise<bigint> {
  return publicClient.readContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPointAbi,
    functionName: 'getNonce',
    args: [sender, NONCE_KEY],
  })
}

// A wallet has code once its first operation has deployed it.
export async function readIsDeployed(address: Address): Promise<boolean> {
  const code = await publicClient.getCode({ address })
  return code !== undefined && code !== NO_CODE
}

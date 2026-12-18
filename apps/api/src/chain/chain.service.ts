import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import {
  accountFactoryAbi,
  chain,
  ENTRY_POINT_ADDRESS,
  entryPointAbi,
  FACTORY_ADDRESS,
} from '@passkey-wallet/shared'
import { type Address, createPublicClient, type Hex, http, type PublicClient } from 'viem'
import { CONFIG, type Config } from '../config.ts'

// A slow RPC must not hold a request for long: 5 seconds per try, one retry, then 503.
const RPC_TIMEOUT_MS = 5_000
const RPC_RETRY_COUNT = 1

// ERC-4337 nonces have a 192-bit key and a sequence. The app uses only key 0, so its operations run
// one after another.
const NONCE_KEY = 0n

const CHAIN_UNAVAILABLE_MESSAGE = 'The chain could not be reached, try again later'

// Runs one chain read for a request. Any failure becomes 503, so the visitor can try again later.
export async function readChain<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch {
    throw new ServiceUnavailableException(CHAIN_UNAVAILABLE_MESSAGE)
  }
}

// Asks the chain for a wallet address. Only reads; this service holds no keys.
export abstract class ChainService {
  abstract predictAddress(initData: Hex): Promise<Address>
  // The next nonce the EntryPoint will accept for this sender (key 0).
  abstract getNonce(sender: Address): Promise<bigint>
}

@Injectable()
export class ViemChainService extends ChainService {
  // Public so the tests can check the transport settings without a network call.
  readonly client: PublicClient

  constructor(@Inject(CONFIG) config: Config) {
    super()
    const transport = http(config.sepoliaRpcUrl, {
      timeout: RPC_TIMEOUT_MS,
      retryCount: RPC_RETRY_COUNT,
    })
    this.client = createPublicClient({ chain, transport })
  }

  predictAddress(initData: Hex): Promise<Address> {
    return this.client.readContract({
      address: FACTORY_ADDRESS,
      abi: accountFactoryAbi,
      functionName: 'predictAddress',
      args: [initData],
    })
  }

  getNonce(sender: Address): Promise<bigint> {
    return this.client.readContract({
      address: ENTRY_POINT_ADDRESS,
      abi: entryPointAbi,
      functionName: 'getNonce',
      args: [sender, NONCE_KEY],
    })
  }
}

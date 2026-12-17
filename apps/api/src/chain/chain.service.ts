import { Inject, Injectable } from '@nestjs/common'
import {
  accountFactoryAbi,
  chain,
  ENTRY_POINT_ADDRESS,
  entryPointAbi,
  FACTORY_ADDRESS,
} from '@passkey-wallet/shared'
import { type Address, createPublicClient, type Hex, http, type PublicClient } from 'viem'
import { CONFIG, type Config } from '../config.ts'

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
    // A slow RPC must not hold a request for long: 5 seconds per try, one retry, then 503.
    const transport = http(config.sepoliaRpcUrl, { timeout: 5_000, retryCount: 1 })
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
      args: [sender, 0n],
    })
  }
}

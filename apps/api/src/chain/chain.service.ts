import { Inject, Injectable } from '@nestjs/common'
import { accountFactoryAbi, chain, FACTORY_ADDRESS } from '@passkey-wallet/shared'
import { type Address, createPublicClient, type Hex, http, type PublicClient } from 'viem'
import { CONFIG, type Config } from '../config.ts'

// Asks the chain for a wallet address. Only reads; this service holds no keys.
export abstract class ChainService {
  abstract predictAddress(initData: Hex): Promise<Address>
}

@Injectable()
export class ViemChainService extends ChainService {
  private readonly client: PublicClient

  constructor(@Inject(CONFIG) config: Config) {
    super()
    this.client = createPublicClient({ chain, transport: http(config.sepoliaRpcUrl) })
  }

  predictAddress(initData: Hex): Promise<Address> {
    return this.client.readContract({
      address: FACTORY_ADDRESS,
      abi: accountFactoryAbi,
      functionName: 'predictAddress',
      args: [initData],
    })
  }
}

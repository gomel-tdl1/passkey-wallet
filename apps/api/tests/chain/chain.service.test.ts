import { describe, expect, it } from 'vitest'
import { ViemChainService } from '../../src/chain/chain.service.ts'

describe('ViemChainService', () => {
  it('gives the RPC call a 5 second timeout and one retry', () => {
    // Building the service does not connect, so no network is used.
    const service = new ViemChainService({
      databaseUrl: 'postgres://fake',
      sepoliaRpcUrl: 'https://rpc.example.invalid/fake',
      bundlerUrl: 'https://bundler.example.invalid/rpc',
      apiPort: 3001,
    })

    expect(service.client.transport.timeout).toBe(5_000)
    expect(service.client.transport.retryCount).toBe(1)
  })
})

import { describe, expect, it } from 'vitest'
import { ViemChainService } from '../../src/chain/chain.service.ts'
import { testConfig } from '../helpers/config.ts'

describe('ViemChainService', () => {
  it('gives the RPC call a 5 second timeout and one retry', () => {
    // Building the service does not connect, so no network is used.
    const service = new ViemChainService(testConfig)

    expect(service.client.transport.timeout).toBe(5_000)
    expect(service.client.transport.retryCount).toBe(1)
  })
})

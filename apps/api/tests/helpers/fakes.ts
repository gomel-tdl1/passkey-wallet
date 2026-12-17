import type { Address, Hex } from 'viem'
import { BundlerService, type JsonRpcResponse } from '../../src/bundler/bundler.service.ts'
import { ChainService } from '../../src/chain/chain.service.ts'

// Replaces the chain. Every answer can be changed by a test, and it can be made to fail.
// Lets `parties` callers wait for each other: every call waits until all of them have arrived.
export function barrier(parties: number): () => Promise<void> {
  let arrived = 0
  let release: () => void = () => {}
  const open = new Promise<void>((resolve) => {
    release = resolve
  })
  return async () => {
    arrived += 1
    if (arrived === parties) release()
    await open
  }
}

export class FakeChain extends ChainService {
  nonce = 0n
  nonceFails = false
  // Runs inside getNonce before it answers, so a test can hold two requests at the same point.
  gate: (() => Promise<void>) | undefined
  readonly predicted: Address

  constructor(predicted: Address) {
    super()
    this.predicted = predicted
  }

  async predictAddress(_initData: Hex): Promise<Address> {
    return this.predicted
  }

  async getNonce(_sender: Address): Promise<bigint> {
    if (this.gate) await this.gate()
    if (this.nonceFails) throw new Error('RPC is down')
    return this.nonce
  }
}

export type BundlerCall = { method: string; params: unknown[] }

// Replaces the bundler. It records every call, and `answer` decides what each call gets back.
export class FakeBundler extends BundlerService {
  readonly calls: BundlerCall[] = []
  answer: (method: string, params: unknown[]) => Promise<JsonRpcResponse> = async (method) =>
    method === 'eth_sendUserOperation' ? { result: `0x${'ee'.repeat(32)}` } : { result: null }

  async request(method: string, params: unknown[]): Promise<JsonRpcResponse> {
    this.calls.push({ method, params })
    return this.answer(method, params)
  }

  sentOperations(): BundlerCall[] {
    return this.calls.filter((call) => call.method === 'eth_sendUserOperation')
  }
}

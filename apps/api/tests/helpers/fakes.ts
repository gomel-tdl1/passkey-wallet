import type { Address, Hex } from 'viem'
import { BundlerService, type JsonRpcResponse } from '../../src/bundler/bundler.service.ts'
import { ChainService } from '../../src/chain/chain.service.ts'
import type { Clock } from '../../src/common/clock.ts'
import type { ProviderResult, ScamProvider } from '../../src/scam/provider.ts'

// A promise that a test resolves by hand, so the order of events in a test is fixed.
export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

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

// Replaces the chain. Every answer can be changed by a test, and each call can be made to fail.
export class FakeChain extends ChainService {
  readonly predicted: Address
  // Every initData that predictAddress received.
  readonly received: Hex[] = []
  predictFails = false
  // Runs inside predictAddress before it answers, so a test can simulate a concurrent request.
  beforePredict: ((initData: Hex) => Promise<void>) | undefined
  nonce = 0n
  nonceFails = false
  // Runs inside getNonce before it answers, so a test can hold two requests at the same point.
  beforeNonce: (() => Promise<void>) | undefined

  constructor(predicted: Address) {
    super()
    this.predicted = predicted
  }

  async predictAddress(initData: Hex): Promise<Address> {
    this.received.push(initData)
    if (this.beforePredict) await this.beforePredict(initData)
    if (this.predictFails) throw new Error('RPC is down')
    return this.predicted
  }

  async getNonce(_sender: Address): Promise<bigint> {
    if (this.beforeNonce) await this.beforeNonce()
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

  // Makes eth_sendUserOperation answer this way. Other methods keep their current answers.
  answerSends(answer: () => JsonRpcResponse): void {
    this.answerMethod('eth_sendUserOperation', answer)
  }

  // Makes receipt checks answer this way. The answer gets the hash that was asked about.
  answerReceipts(answer: (hash: string) => JsonRpcResponse): void {
    this.answerMethod('eth_getUserOperationReceipt', (params) => answer(String(params[0])))
  }

  private answerMethod(method: string, answer: (params: unknown[]) => JsonRpcResponse): void {
    const previous = this.answer
    this.answer = async (called, params) =>
      called === method ? answer(params) : previous(called, params)
  }
}

// Replaces a scam provider. It records every address asked, and `answer` decides the reply.
export class FakeScamProvider implements ScamProvider {
  readonly name: string
  readonly checked: Address[] = []
  // Every signal that check received, so a test can see whether it was aborted.
  readonly signals: AbortSignal[] = []
  answer: (address: Address, signal: AbortSignal) => Promise<ProviderResult>

  constructor(name: string, result: ProviderResult) {
    this.name = name
    this.answer = async () => result
  }

  check(address: Address, signal: AbortSignal): Promise<ProviderResult> {
    this.checked.push(address)
    this.signals.push(signal)
    return this.answer(address, signal)
  }
}

// A clock that only moves when a test says so.
export class FakeClock implements Clock {
  time = 0

  now(): number {
    return this.time
  }

  advance(ms: number): void {
    this.time += ms
  }
}

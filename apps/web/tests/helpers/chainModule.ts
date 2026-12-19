import { vi } from 'vitest'

// The chain reads of the wallet entity, replaced by mocks. The page never reaches a Sepolia RPC from
// a test. Each test file mocks the api module with this factory, so every importer gets the mocks.
export function withMockedChainReads<T extends object>(actual: T) {
  return {
    ...actual,
    readBalance: vi.fn(),
    readNonce: vi.fn(),
    readIsDeployed: vi.fn(),
  }
}

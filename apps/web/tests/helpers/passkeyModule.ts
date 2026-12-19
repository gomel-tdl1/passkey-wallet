import { vi } from 'vitest'

// The browser calls of the passkey module, replaced by mocks. The rest of the module stays real, so
// tests still use the real cancel check. Each test file calls vi.mock with this factory.
export function withMockedPasskeys<T extends object>(actual: T) {
  return {
    ...actual,
    isPasskeySupported: vi.fn(() => true),
    createPasskey: vi.fn(),
    signChallenge: vi.fn(),
    signOperation: vi.fn(),
  }
}

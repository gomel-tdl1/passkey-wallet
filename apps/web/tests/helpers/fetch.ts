import { type Mock, vi } from 'vitest'

// Replaces fetch with a mock for one test. Call vi.unstubAllGlobals() after each test.
export function stubFetch(): Mock<typeof fetch> {
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

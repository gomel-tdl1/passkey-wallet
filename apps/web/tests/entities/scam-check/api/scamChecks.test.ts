import { afterEach, expect, it, vi } from 'vitest'
import { fetchScamCheck } from '@/entities/scam-check/api/scamChecks.ts'
import { ApiError, UnexpectedAnswerError } from '@/shared/api/index.ts'
import { stubFetch } from '../../../helpers/fetch.ts'
import { jsonResponse } from '../../../helpers/responses.ts'

const ADDRESS = `0x${'11'.repeat(20)}` as const
const OTHER_ADDRESS = `0x${'22'.repeat(20)}`
const NOT_REPORTED = { address: ADDRESS, decision: 'not_reported', findings: [], unavailable: [] }

afterEach(() => {
  vi.unstubAllGlobals()
})

it('asks the API for the address and returns its answer', async () => {
  const fetchMock = stubFetch()
  fetchMock.mockResolvedValue(jsonResponse(200, NOT_REPORTED))

  expect(await fetchScamCheck(ADDRESS)).toEqual(NOT_REPORTED)
  expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/scam-checks/${ADDRESS}`)
})

it.each([500, 429])('throws an ApiError with status %i', async (status) => {
  stubFetch().mockResolvedValue(jsonResponse(status, { message: 'error' }))

  const failure = await fetchScamCheck(ADDRESS).catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(ApiError)
  expect((failure as ApiError).status).toBe(status)
})

it('throws UnexpectedAnswerError for an answer that does not parse', async () => {
  stubFetch().mockResolvedValue(jsonResponse(200, { decision: 'safe' }))

  await expect(fetchScamCheck(ADDRESS)).rejects.toBeInstanceOf(UnexpectedAnswerError)
})

it('throws UnexpectedAnswerError for an answer about another address', async () => {
  stubFetch().mockResolvedValue(jsonResponse(200, { ...NOT_REPORTED, address: OTHER_ADDRESS }))

  await expect(fetchScamCheck(ADDRESS)).rejects.toBeInstanceOf(UnexpectedAnswerError)
})

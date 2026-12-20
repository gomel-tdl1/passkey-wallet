import { readFileSync } from 'node:fs'
import type { Address } from 'viem'
import { afterEach, describe, expect, it } from 'vitest'
import { GoPlusProvider } from '../../src/scam/goplus.ts'
import { testConfig } from '../helpers/config.ts'
import { closeServers, serve } from '../helpers/http.ts'

const ADDRESS: Address = '0x098B716B8Aaf21512996dC57EB0615e2383E2f96'
const FLAGGED_ANSWER_PATH = new URL('./fixtures/goplus-flagged.json', import.meta.url)
const recordedAnswer = JSON.parse(readFileSync(FLAGGED_ANSWER_PATH, 'utf8'))

afterEach(closeServers)

function providerFor(baseUrl: string): GoPlusProvider {
  return new GoPlusProvider({ ...testConfig, goplusUrl: baseUrl })
}

// Serves one body and returns the answer the provider gives for ADDRESS.
async function checkServing(body: string, status = 200) {
  const baseUrl = await serve((_request, response) => {
    response.statusCode = status
    response.setHeader('Content-Type', 'application/json')
    response.end(body)
  })
  return providerFor(baseUrl).check(ADDRESS)
}

// A GoPlus answer in which every flag is "0". A test sets only the fields it is about.
function quietAnswer(fields: Record<string, unknown>) {
  const quietFlags = Object.fromEntries(Object.keys(recordedAnswer.result).map((key) => [key, '0']))
  return {
    code: 1,
    message: 'ok',
    result: {
      ...quietFlags,
      data_source: '',
      number_of_malicious_contracts_created: '0',
      ...fields,
    },
  }
}

describe('GoPlusProvider', () => {
  it('reports the recorded answer as flagged, with its reasons and sources', async () => {
    const result = await checkServing(JSON.stringify(recordedAnswer))

    expect(result).toEqual({
      status: 'flagged',
      reasons: [
        'Suspected of malicious activity',
        'Reported for stealing attacks',
        'On a sanctions list',
      ],
      sources: ['SlowMist', 'BlockSec'],
    })
  })

  it('asks GoPlus with GET, the address in the path, and no query or key', async () => {
    let received: { method?: string; url?: string; authorization?: string } = {}
    const baseUrl = await serve((request, response) => {
      received = {
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
      }
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(recordedAnswer))
    })

    await providerFor(baseUrl).check(ADDRESS)

    expect(received.method).toBe('GET')
    expect(received.url).toBe(`/api/v1/address_security/${ADDRESS}`)
    expect(received.url).not.toContain('chain_id')
    expect(received.authorization).toBeUndefined()
  })

  it('does not double the slash when GOPLUS_URL ends in one', async () => {
    let receivedPath: string | undefined
    const baseUrl = await serve((request, response) => {
      receivedPath = request.url
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(recordedAnswer))
    })

    const result = await providerFor(`${baseUrl}/`).check(ADDRESS)

    expect(receivedPath).toBe(`/api/v1/address_security/${ADDRESS}`)
    expect(result).toMatchObject({ status: 'flagged' })
  })

  it('keeps a path in GOPLUS_URL in front of the GoPlus path', async () => {
    let receivedPath: string | undefined
    const baseUrl = await serve((request, response) => {
      receivedPath = request.url
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(recordedAnswer))
    })

    await providerFor(`${baseUrl}/goplus`).check(ADDRESS)

    expect(receivedPath).toBe(`/goplus/api/v1/address_security/${ADDRESS}`)
  })

  it('reports not_reported when no flag is set and the count is 0', async () => {
    const result = await checkServing(JSON.stringify(quietAnswer({ data_source: '' })))

    expect(result).toEqual({ status: 'not_reported' })
  })

  it('reports a count of 0 given as a number as not_reported', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ number_of_malicious_contracts_created: 0 })),
    )

    expect(result).toEqual({ status: 'not_reported' })
  })

  it('flags an address for creating malicious contracts, given as a string', async () => {
    const result = await checkServing(
      JSON.stringify(
        quietAnswer({ data_source: 'GoPlus', number_of_malicious_contracts_created: '3' }),
      ),
    )

    expect(result).toEqual({
      status: 'flagged',
      reasons: ['Reported for creating malicious contracts: 3'],
      sources: ['GoPlus'],
    })
  })

  it('flags an address for creating malicious contracts, given as a number', async () => {
    const result = await checkServing(
      JSON.stringify(
        quietAnswer({ data_source: 'GoPlus', number_of_malicious_contracts_created: 3 }),
      ),
    )

    expect(result).toEqual({
      status: 'flagged',
      reasons: ['Reported for creating malicious contracts: 3'],
      sources: ['GoPlus'],
    })
  })

  it('shows an unknown flag with its field name, so nothing is hidden', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ new_scam_type: '1', data_source: 'SlowMist' })),
    )

    expect(result).toEqual({
      status: 'flagged',
      reasons: ['Reported by GoPlus: new_scam_type'],
      sources: ['SlowMist'],
    })
  })

  it('does not count contract_address as a flag', async () => {
    const result = await checkServing(JSON.stringify(quietAnswer({ contract_address: '1' })))

    expect(result).toEqual({ status: 'not_reported' })
  })

  it('counts a flag given as the number 1 as set', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ sanctioned: 1, data_source: 'SlowMist' })),
    )

    expect(result).toEqual({
      status: 'flagged',
      reasons: ['On a sanctions list'],
      sources: ['SlowMist'],
    })
  })

  it('shows a field named like an Object method as an unknown flag', async () => {
    const result = await checkServing(JSON.stringify(quietAnswer({ constructor: '1' })))

    expect(result).toMatchObject({
      status: 'flagged',
      reasons: ['Reported by GoPlus: constructor'],
    })
  })

  it('does not count data_source as a flag, even when it is "1"', async () => {
    const result = await checkServing(JSON.stringify(quietAnswer({ data_source: '1' })))

    expect(result).toEqual({ status: 'not_reported' })
  })

  it('uses GoPlus as the source when data_source is empty', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ stealing_attack: '1', data_source: '' })),
    )

    expect(result).toMatchObject({ status: 'flagged', sources: ['GoPlus'] })
  })

  it('splits data_source on commas, trims each source and drops empty ones', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ stealing_attack: '1', data_source: ' SlowMist , ,BlockSec ' })),
    )

    expect(result).toMatchObject({ status: 'flagged', sources: ['SlowMist', 'BlockSec'] })
  })

  it('uses GoPlus as the source when data_source is missing', async () => {
    const answer = structuredClone(quietAnswer({ phishing_activities: '1' }))
    delete (answer.result as Record<string, unknown>).data_source

    const result = await checkServing(JSON.stringify(answer))

    expect(result).toEqual({
      status: 'flagged',
      reasons: ['Reported for phishing'],
      sources: ['GoPlus'],
    })
  })

  it('is unavailable when GoPlus answers with a code other than 1', async () => {
    const result = await checkServing(
      JSON.stringify({ code: 4029, message: 'too many requests', result: null }),
    )

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when GoPlus answers with HTTP 500', async () => {
    const result = await checkServing('internal error', 500)

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when GoPlus answers with HTTP 500 and a valid answer body', async () => {
    const result = await checkServing(JSON.stringify(recordedAnswer), 500)

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when GoPlus answers with HTTP 429 and a valid answer body', async () => {
    const result = await checkServing(JSON.stringify(recordedAnswer), 429)

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when GoPlus cannot be reached', async () => {
    const baseUrl = await serve(() => {})
    await closeServers()

    const result = await providerFor(baseUrl).check(ADDRESS)

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when the body is not JSON', async () => {
    const result = await checkServing('not json')

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when the result has the wrong shape or the code is missing', async () => {
    expect(await checkServing(JSON.stringify({ code: 1, result: 'oops' }))).toEqual({
      status: 'unavailable',
    })
    expect(await checkServing(JSON.stringify({ message: 'ok' }))).toEqual({
      status: 'unavailable',
    })
  })

  it('is unavailable when the malicious contract count is not a number', async () => {
    const result = await checkServing(
      JSON.stringify(quietAnswer({ number_of_malicious_contracts_created: 'many' })),
    )

    expect(result).toEqual({ status: 'unavailable' })
  })

  it('is unavailable when the malicious contract count is not a whole number', async () => {
    const fraction = await checkServing(
      JSON.stringify(quietAnswer({ number_of_malicious_contracts_created: 2.5 })),
    )
    const negative = await checkServing(
      JSON.stringify(quietAnswer({ number_of_malicious_contracts_created: -1 })),
    )

    expect(fraction).toEqual({ status: 'unavailable' })
    expect(negative).toEqual({ status: 'unavailable' })
  })

  it('is named GoPlus', () => {
    expect(providerFor('https://goplus.example.invalid').name).toBe('GoPlus')
  })
})

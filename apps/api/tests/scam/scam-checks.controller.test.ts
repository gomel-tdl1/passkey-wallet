import type { Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Clock } from '../../src/common/clock.ts'
import { DEMO_SCAM_ADDRESS, DemoListProvider } from '../../src/scam/demo-list.ts'
import { GoPlusProvider } from '../../src/scam/goplus.ts'
import type { ProviderResult, ScamProvider } from '../../src/scam/provider.ts'
import { closeApps, getScamCheck, startApp } from '../helpers/app.ts'
import { testConfig } from '../helpers/config.ts'
import { barrier, FakeChain, FakeClock, FakeScamProvider } from '../helpers/fakes.ts'
import { closeServers, serve } from '../helpers/http.ts'
import { FLAGGED_FOR_PHISHING, NOT_REPORTED, SAMPLE_ADDRESS, UNAVAILABLE } from '../helpers/scam.ts'

const UPPER_ADDRESS = `0x${'AB'.repeat(20)}`
const DEMO_FINDING = {
  provider: 'Demo list',
  reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
  sources: ['Passkey Wallet demo list'],
}

afterEach(closeApps)
afterEach(closeServers)
afterEach(() => vi.useRealTimers())

// A fresh app with a fake chain. The clock defaults to a new one that the test can move.
function start(scamProviders: ScamProvider[], clock: Clock = new FakeClock()) {
  return startApp({ chain: new FakeChain(SAMPLE_ADDRESS), scamProviders, clock })
}

// GoPlus first, then the demo list, as the app registers them.
function providerPair(goplusResult: ProviderResult, demoResult: ProviderResult = NOT_REPORTED) {
  const goplus = new FakeScamProvider('GoPlus', goplusResult)
  const demo = new FakeScamProvider('Demo list', demoResult)
  return { goplus, demo, providers: [goplus, demo] }
}

async function getBody(server: Server, address: string) {
  const response = await getScamCheck(server, address)
  expect(response.status).toBe(200)
  return response.body
}

describe('GET /scam-checks/:address: decisions', () => {
  it('says scam when one provider flags the address', async () => {
    const { providers } = providerPair(FLAGGED_FOR_PHISHING)
    const { server } = await start(providers)

    expect(await getBody(server, SAMPLE_ADDRESS)).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'scam',
      findings: [{ provider: 'GoPlus', reasons: ['Reported for phishing'], sources: ['SlowMist'] }],
      unavailable: [],
    })
  })

  it('says scam for the demo address when only the demo list flags it', async () => {
    const goplus = new FakeScamProvider('GoPlus', NOT_REPORTED)
    const { server } = await start([goplus, new DemoListProvider()])

    expect(await getBody(server, DEMO_SCAM_ADDRESS)).toEqual({
      address: '0x5CA1AB1E00000000000000000000000000000000',
      decision: 'scam',
      findings: [DEMO_FINDING],
      unavailable: [],
    })
  })

  it('says not_reported when every provider answers and none flags it', async () => {
    const { providers } = providerPair(NOT_REPORTED, NOT_REPORTED)
    const { server } = await start(providers)

    expect(await getBody(server, SAMPLE_ADDRESS)).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'not_reported',
      findings: [],
      unavailable: [],
    })
  })

  it('says unknown when a provider is unavailable and none flags it', async () => {
    const { providers } = providerPair(UNAVAILABLE, NOT_REPORTED)
    const { server } = await start(providers)

    expect(await getBody(server, SAMPLE_ADDRESS)).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'unknown',
      findings: [],
      unavailable: ['GoPlus'],
    })
  })

  it('still says scam when GoPlus is unavailable and the demo list flags the address', async () => {
    const goplus = new FakeScamProvider('GoPlus', UNAVAILABLE)
    const { server } = await start([goplus, new DemoListProvider()])

    expect(await getBody(server, DEMO_SCAM_ADDRESS)).toEqual({
      address: '0x5CA1AB1E00000000000000000000000000000000',
      decision: 'scam',
      findings: [DEMO_FINDING],
      unavailable: ['GoPlus'],
    })
  })

  it('says unknown when a provider throws', async () => {
    const { goplus, providers } = providerPair(FLAGGED_FOR_PHISHING, NOT_REPORTED)
    goplus.answer = async () => {
      throw new Error('GoPlus broke')
    }
    const { server } = await start(providers)

    expect(await getBody(server, SAMPLE_ADDRESS)).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'unknown',
      findings: [],
      unavailable: ['GoPlus'],
    })
  })

  it('says unknown when a provider does not answer within 3 seconds', async () => {
    const { goplus, providers } = providerPair(NOT_REPORTED, NOT_REPORTED)
    let markAsked: () => void = () => {}
    const asked = new Promise<void>((resolve) => {
      markAsked = resolve
    })
    goplus.answer = () => {
      markAsked()
      return new Promise<ProviderResult>(() => {})
    }
    const { server } = await start(providers)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    let response: Awaited<ReturnType<typeof getScamCheck>> | undefined
    const done = getScamCheck(server, SAMPLE_ADDRESS).then((answer) => {
      response = answer
    })
    await asked
    await vi.advanceTimersByTimeAsync(3_000)
    await done

    expect(response?.status).toBe(200)
    expect(response?.body).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'unknown',
      findings: [],
      unavailable: ['GoPlus'],
    })
  })

  it('says unknown when GoPlus gives an answer with an unknown code', async () => {
    const baseUrl = await serve((_request, response) => {
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({ code: 2, message: 'unknown code', result: {} }))
    })
    const goplus = new GoPlusProvider({ ...testConfig, goplusUrl: baseUrl })
    const { server } = await start([goplus, new FakeScamProvider('Demo list', NOT_REPORTED)])

    expect(await getBody(server, SAMPLE_ADDRESS)).toEqual({
      address: SAMPLE_ADDRESS,
      decision: 'unknown',
      findings: [],
      unavailable: ['GoPlus'],
    })
  })

  it('asks every provider at the same time', async () => {
    const { goplus, demo, providers } = providerPair(NOT_REPORTED, NOT_REPORTED)
    const bothAsked = barrier(2)
    const waitForBoth = async () => {
      await bothAsked()
      return NOT_REPORTED
    }
    goplus.answer = waitForBoth
    demo.answer = waitForBoth
    const { server } = await start(providers)

    const body = await getBody(server, SAMPLE_ADDRESS)

    expect(body.decision).toBe('not_reported')
  })
})

describe('GET /scam-checks/:address: cache', () => {
  it('does not ask GoPlus again for an answer it already has', async () => {
    const { goplus, demo, providers } = providerPair(FLAGGED_FOR_PHISHING, NOT_REPORTED)
    const { server } = await start(providers)

    const first = await getBody(server, SAMPLE_ADDRESS)
    const second = await getBody(server, SAMPLE_ADDRESS)

    expect(second).toEqual(first)
    expect(goplus.checked).toHaveLength(1)
    expect(demo.checked).toHaveLength(1)
  })

  it('does not keep an unavailable answer, so the next request asks again', async () => {
    const { goplus, providers } = providerPair(UNAVAILABLE, NOT_REPORTED)
    goplus.answer = async () => (goplus.checked.length === 1 ? UNAVAILABLE : NOT_REPORTED)
    const { server } = await start(providers)

    await getBody(server, SAMPLE_ADDRESS)
    const second = await getBody(server, SAMPLE_ADDRESS)

    expect(goplus.checked).toHaveLength(2)
    expect(second).toMatchObject({ decision: 'not_reported', unavailable: [] })
  })

  it('asks GoPlus again but not the demo list when only GoPlus was unavailable', async () => {
    const { goplus, demo, providers } = providerPair(UNAVAILABLE, NOT_REPORTED)
    const { server } = await start(providers)

    await getBody(server, SAMPLE_ADDRESS)
    await getBody(server, SAMPLE_ADDRESS)

    expect(goplus.checked).toHaveLength(2)
    expect(demo.checked).toHaveLength(1)
  })

  it('shares one entry between upper and lower case', async () => {
    const { goplus, providers } = providerPair(FLAGGED_FOR_PHISHING, NOT_REPORTED)
    const { server } = await start(providers)

    const first = await getBody(server, UPPER_ADDRESS)
    const second = await getBody(server, SAMPLE_ADDRESS)

    expect(goplus.checked).toHaveLength(1)
    expect(first).toMatchObject({ address: UPPER_ADDRESS, decision: 'scam' })
    expect(second).toMatchObject({ address: SAMPLE_ADDRESS, decision: 'scam' })
  })

  it('asks again once an answer is older than 10 minutes', async () => {
    const clock = new FakeClock()
    const { goplus, providers } = providerPair(FLAGGED_FOR_PHISHING, NOT_REPORTED)
    const { server } = await start(providers, clock)

    await getBody(server, SAMPLE_ADDRESS)
    clock.advance(599_999)
    await getBody(server, SAMPLE_ADDRESS)
    expect(goplus.checked).toHaveLength(1)

    clock.advance(1)
    await getBody(server, SAMPLE_ADDRESS)
    expect(goplus.checked).toHaveLength(2)
  })
})

describe('GET /scam-checks/:address: input and limits', () => {
  it.each([
    ['a short address', '0x1234'],
    ['text that is not an address', 'not-an-address'],
    ['a non-hex address', `0x${'zz'.repeat(20)}`],
  ])('answers 400 for %s and asks no provider', async (_label, address) => {
    const { goplus, demo, providers } = providerPair(NOT_REPORTED, NOT_REPORTED)
    const { server } = await start(providers)

    const response = await getScamCheck(server, address)

    expect(response.status).toBe(400)
    expect(goplus.checked).toHaveLength(0)
    expect(demo.checked).toHaveLength(0)
  })

  it('answers 429 to the 31st request within a minute', async () => {
    const { providers } = providerPair(NOT_REPORTED, NOT_REPORTED)
    const { server } = await start(providers)

    for (let i = 0; i < 30; i++) {
      expect((await getScamCheck(server, SAMPLE_ADDRESS)).status).toBe(200)
    }
    expect((await getScamCheck(server, SAMPLE_ADDRESS)).status).toBe(429)
  })
})

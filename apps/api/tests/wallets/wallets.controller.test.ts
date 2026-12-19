import { encodeInitData } from '@passkey-wallet/shared'
import { newPasskey } from '@passkey-wallet/shared/testing'
import request from 'supertest'
import type { Address } from 'viem'
import { afterEach, describe, expect, it } from 'vitest'
import { saveWallet } from '../../src/db/wallets.ts'
import { closeApps, createWallet, getWallet, postWallet, startApp } from '../helpers/app.ts'
import { FakeChain } from '../helpers/fakes.ts'

const FIXED_ADDRESS = `0x${'Ab'.repeat(20)}` as Address
// The address of a wallet saved by a concurrent request in the race tests.
const OTHER_ADDRESS = `0x${'Cd'.repeat(20)}` as Address

afterEach(closeApps)

// A fresh app for each test: its own database, its own fake chain, its own rate limits.
async function start(chain = new FakeChain(FIXED_ADDRESS)) {
  const { server, db } = await startApp({ chain })
  return { server, chain, db }
}

describe('POST /wallets', () => {
  it('saves a new wallet, returns it in lower case, and asks the chain for the init data', async () => {
    const { server, chain } = await start()
    const { x, y } = newPasskey()

    const created = await createWallet(server, 'passkey-1', { x, y })

    expect(created.status).toBe(201)
    expect(created.body).toEqual({
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address: FIXED_ADDRESS.toLowerCase(),
    })
    expect(chain.received).toEqual([encodeInitData(x, y)])

    const found = await getWallet(server, 'passkey-1')
    expect(found.status).toBe(200)
    expect(found.body).toEqual(created.body)
  })

  it('returns the stored wallet with 200 when the same passkey ID and key are sent again', async () => {
    const { server } = await start()
    const { x, y } = newPasskey()
    const first = await createWallet(server, 'passkey-1', { x, y })

    const again = await postWallet(server, {
      passkeyId: 'passkey-1',
      publicKeyX: `0x${x.slice(2).toUpperCase()}`,
      publicKeyY: `0x${y.slice(2).toUpperCase()}`,
    })

    expect(again.status).toBe(200)
    expect(again.body).toEqual(first.body)
  })

  it('refuses a saved passkey ID with a different key and keeps the first key', async () => {
    const { server } = await start()
    const first = newPasskey()
    await createWallet(server, 'passkey-1', first)
    const other = newPasskey()

    const refused = await createWallet(server, 'passkey-1', other)

    expect(refused.status).toBe(409)
    expect(refused.body.message).toBe('This passkey ID is already saved with another key')

    const found = await getWallet(server, 'passkey-1')
    expect(found.body.publicKeyX).toBe(first.x)
    expect(found.body.publicKeyY).toBe(first.y)
  })

  it('refuses a second passkey ID whose key gives an address that is already used', async () => {
    const { server } = await start()
    const { x, y } = newPasskey()
    await createWallet(server, 'passkey-1', { x, y })

    const other = newPasskey()
    const second = await createWallet(server, 'passkey-2', other)

    expect(second.status).toBe(409)
    expect((await getWallet(server, 'passkey-2')).status).toBe(404)
  })

  it('refuses a public key that is not on the P-256 curve, and a key of the wrong length', async () => {
    const { server, chain } = await start()
    const notOnCurve = {
      passkeyId: 'passkey-1',
      publicKeyX: `0x${'11'.repeat(32)}`,
      publicKeyY: `0x${'22'.repeat(32)}`,
    }
    const wrongLength = {
      passkeyId: 'passkey-1',
      publicKeyX: '0x1234',
      publicKeyY: newPasskey().y,
    }

    expect((await postWallet(server, notOnCurve)).status).toBe(400)
    expect((await postWallet(server, wrongLength)).status).toBe(400)
    expect(chain.received).toHaveLength(0)
    expect((await getWallet(server, 'passkey-1')).status).toBe(404)
  })

  it.each([
    ['an empty passkey ID', ''],
    ['a passkey ID with a slash', 'abc/def'],
    ['a passkey ID with padding', 'abc='],
    ['a passkey ID of 1365 characters', 'a'.repeat(1365)],
    ['a passkey ID of 1367 characters', 'a'.repeat(1367)],
  ])('refuses %s', async (_name, passkeyId) => {
    const { server } = await start()
    const { x, y } = newPasskey()

    const response = await postWallet(server, { passkeyId, publicKeyX: x, publicKeyY: y })

    expect(response.status).toBe(400)
  })

  it('accepts a passkey ID of exactly 1364 characters (1023 bytes)', async () => {
    const { server } = await start()
    const { x, y } = newPasskey()

    const response = await createWallet(server, 'a'.repeat(1364), { x, y })

    expect(response.status).toBe(201)
  })

  it('refuses a field that the schema does not know', async () => {
    const { server } = await start()
    const { x, y } = newPasskey()

    const response = await postWallet(server, {
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      admin: true,
    })

    expect(response.status).toBe(400)
    expect((await getWallet(server, 'passkey-1')).status).toBe(404)
  })

  it('answers 503 and saves nothing when the chain call fails', async () => {
    const chain = new FakeChain(FIXED_ADDRESS)
    chain.predictFails = true
    const { server } = await start(chain)
    const { x, y } = newPasskey()

    const response = await createWallet(server, 'passkey-1', { x, y })

    expect(response.status).toBe(503)
    expect((await getWallet(server, 'passkey-1')).status).toBe(404)
  })

  it('limits each client to 10 requests a minute', async () => {
    const { server } = await start()

    for (let i = 0; i < 10; i++) {
      const { x, y } = newPasskey()
      // The first request saves a wallet. The other nine use new keys with the same address, so
      // each is refused with 409. None of them is limited yet, so none is a 429.
      const response = await postWallet(server, {
        passkeyId: `passkey-${i}`,
        publicKeyX: x,
        publicKeyY: y,
      })
      expect(response.status).not.toBe(429)
    }

    const { x, y } = newPasskey()
    const limited = await createWallet(server, 'passkey-11', { x, y })
    expect(limited.status).toBe(429)
  })

  it('refuses a body over 10 kB with 413', async () => {
    const { server } = await start()

    const response = await request(server)
      .post('/wallets')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ passkeyId: 'a'.repeat(11_000) }))

    expect(response.status).toBe(413)
  })
})

describe('POST /wallets body types', () => {
  it('refuses a form-encoded body, so a web form on another site cannot create a wallet', async () => {
    const { server } = await start()
    const { x, y } = newPasskey()

    const response = await request(server)
      .post('/wallets')
      .type('form')
      .send(`passkeyId=passkey-1&publicKeyX=${x}&publicKeyY=${y}`)

    expect(response.status).toBe(400)
    expect((await getWallet(server, 'passkey-1')).status).toBe(404)
  })
})

describe('a passkey ID that another request saves while this one waits for the chain', () => {
  it('refuses a different key with 409 and keeps the key that was saved first', async () => {
    const chain = new FakeChain(FIXED_ADDRESS)
    const { server, db } = await start(chain)
    const saved = newPasskey()
    const posted = newPasskey()
    chain.beforePredict = async () => {
      await saveWallet(db, {
        passkeyId: 'passkey-1',
        publicKeyX: saved.x,
        publicKeyY: saved.y,
        address: OTHER_ADDRESS,
      })
    }

    const response = await createWallet(server, 'passkey-1', posted)

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('This passkey ID is already saved with another key')

    const found = await getWallet(server, 'passkey-1')
    expect(found.body.publicKeyX).toBe(saved.x)
    expect(found.body.publicKeyY).toBe(saved.y)
  })

  it('answers 200 with the saved wallet when the concurrent row has the same key', async () => {
    const chain = new FakeChain(FIXED_ADDRESS)
    const { server, db } = await start(chain)
    const { x, y } = newPasskey()
    chain.beforePredict = async () => {
      await saveWallet(db, {
        passkeyId: 'passkey-1',
        publicKeyX: x,
        publicKeyY: y,
        address: OTHER_ADDRESS,
      })
    }

    const response = await createWallet(server, 'passkey-1', { x, y })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      passkeyId: 'passkey-1',
      publicKeyX: x,
      publicKeyY: y,
      address: OTHER_ADDRESS.toLowerCase(),
    })
  })
})

describe('a saved passkey ID, while the chain is down', () => {
  it('answers a retry with the same key from the stored wallet, and refuses another key, without calling the chain', async () => {
    const chain = new FakeChain(FIXED_ADDRESS)
    const { server } = await start(chain)
    const first = newPasskey()
    const created = await createWallet(server, 'passkey-1', first)
    expect(created.status).toBe(201)

    chain.predictFails = true
    const callsBefore = chain.received.length

    const retry = await createWallet(server, 'passkey-1', first)
    expect(retry.status).toBe(200)
    expect(retry.body).toEqual(created.body)

    const other = newPasskey()
    const refused = await createWallet(server, 'passkey-1', other)
    expect(refused.status).toBe(409)

    expect(chain.received).toHaveLength(callsBefore)
  })
})

describe('GET /wallets/:passkeyId', () => {
  it('answers 404 for an unknown passkey ID', async () => {
    const { server } = await start()

    expect((await getWallet(server, 'nobody')).status).toBe(404)
  })

  it('answers 400 for a passkey ID that is not base64url', async () => {
    const { server } = await start()

    expect((await getWallet(server, 'bad*id')).status).toBe(400)
  })
})

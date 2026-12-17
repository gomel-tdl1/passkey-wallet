import type { Server } from 'node:http'
import { ENTRY_POINT_ADDRESS } from '@passkey-wallet/shared'
import request from 'supertest'
import type { Address } from 'viem'
import { afterEach, describe, expect, it } from 'vitest'
import { BundlerUnreachableError } from '../../src/bundler/bundler.service.ts'
import { saveWallet } from '../../src/db/wallets.ts'
import { closeApps, startApp } from '../helpers/app.ts'
import { FakeBundler, FakeChain } from '../helpers/fakes.ts'
import { newPasskey, rpcForm, transfer, wrongChecksum } from '../helpers/operations.ts'

const WALLET = `0x${'ab'.repeat(20)}` as Address
const OTHER_ENTRY_POINT = `0x${'77'.repeat(20)}`
const UNKNOWN_SENDER = `0x${'12'.repeat(20)}` as Address

afterEach(closeApps)

// A fresh app with one saved wallet, and a fake bundler that answers every call with a result.
async function start() {
  const bundler = new FakeBundler()
  const { server, db } = await startApp({ chain: new FakeChain(WALLET), bundler })
  const passkey = newPasskey()
  await saveWallet(db, {
    passkeyId: 'passkey-1',
    publicKeyX: passkey.x,
    publicKeyY: passkey.y,
    address: WALLET,
  })
  return { server, bundler, passkey }
}

function sampleOperation(sender: Address = WALLET) {
  return rpcForm(transfer({ sender }))
}

function call(server: Server, body: unknown) {
  return request(server)
    .post('/bundler')
    .send(body as object)
}

describe('POST /bundler: allowed methods', () => {
  it('passes eth_chainId and pimlico_getUserOperationGasPrice through with the caller id', async () => {
    const { server, bundler } = await start()
    bundler.answer = async (method) =>
      method === 'eth_chainId' ? { result: '0xaa36a7' } : { result: { maxFeePerGas: '0x1' } }

    const chainId = await call(server, {
      jsonrpc: '2.0',
      id: 'abc',
      method: 'eth_chainId',
      params: [],
    })
    const gasPrice = await call(server, {
      jsonrpc: '2.0',
      id: 7,
      method: 'pimlico_getUserOperationGasPrice',
      params: [],
    })

    expect(chainId.status).toBe(200)
    expect(chainId.body).toEqual({ jsonrpc: '2.0', id: 'abc', result: '0xaa36a7' })
    expect(gasPrice.status).toBe(200)
    expect(gasPrice.body).toEqual({ jsonrpc: '2.0', id: 7, result: { maxFeePerGas: '0x1' } })
    expect(bundler.calls).toEqual([
      { method: 'eth_chainId', params: [] },
      { method: 'pimlico_getUserOperationGasPrice', params: [] },
    ])
  })

  it('passes eth_estimateUserOperationGas through for a saved wallet and our EntryPoint', async () => {
    const { server, bundler } = await start()
    bundler.answer = async () => ({ result: { callGasLimit: '0x5208' } })
    const params = [sampleOperation(), ENTRY_POINT_ADDRESS.toLowerCase()]

    const response = await call(server, {
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_estimateUserOperationGas',
      params,
    })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ jsonrpc: '2.0', id: 1, result: { callGasLimit: '0x5208' } })
    expect(bundler.calls).toEqual([{ method: 'eth_estimateUserOperationGas', params }])
  })
})

describe('POST /bundler: calls without parameters', () => {
  // viem sends eth_chainId with no params key at all. A missing key means no parameters.
  it.each(['eth_chainId', 'pimlico_getUserOperationGasPrice'])(
    'passes %s through when the params key is missing, as no parameters',
    async (method) => {
      const { server, bundler } = await start()
      bundler.answer = async () => ({ result: '0xaa36a7' })

      const response = await request(server)
        .post('/bundler')
        .send({ jsonrpc: '2.0', id: 0, method })

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ jsonrpc: '2.0', id: 0, result: '0xaa36a7' })
      expect(bundler.calls).toEqual([{ method, params: [] }])
    },
  )

  it.each([
    ['null', null],
    ['an object', { a: 1 }],
    ['a string', 'x'],
  ])('refuses params that are %s with 400 and never reaches the bundler', async (_name, params) => {
    const { server, bundler } = await start()

    const response = await request(server)
      .post('/bundler')
      .send({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params })

    expect(response.status).toBe(400)
    expect(bundler.calls).toEqual([])
  })
})

describe('POST /bundler: addresses with a wrong checksum', () => {
  it('passes an estimate through when the sender and the EntryPoint have a wrong checksum', async () => {
    const { server, bundler } = await start()
    bundler.answer = async () => ({ result: { callGasLimit: '0x5208' } })
    const params = [
      { ...sampleOperation(), sender: wrongChecksum(WALLET) },
      wrongChecksum(ENTRY_POINT_ADDRESS),
    ]

    const response = await call(server, {
      jsonrpc: '2.0',
      id: 2,
      method: 'eth_estimateUserOperationGas',
      params,
    })

    expect(response.status).toBe(200)
    expect(bundler.calls).toEqual([{ method: 'eth_estimateUserOperationGas', params }])
  })
})

describe('POST /bundler: refused calls', () => {
  it.each([
    ['another EntryPoint', [sampleOperation(), OTHER_ENTRY_POINT]],
    ['an unknown sender', [sampleOperation(UNKNOWN_SENDER), ENTRY_POINT_ADDRESS]],
    ['a third parameter (state overrides)', [sampleOperation(), ENTRY_POINT_ADDRESS, {}]],
  ])('refuses %s with -32602 and never reaches the bundler', async (_name, params) => {
    const { server, bundler } = await start()

    const response = await call(server, {
      jsonrpc: '2.0',
      id: 3,
      method: 'eth_estimateUserOperationGas',
      params,
    })

    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ jsonrpc: '2.0', id: 3, error: { code: -32602 } })
    expect(bundler.calls).toEqual([])
  })

  it.each([
    ['eth_sendUserOperation', [sampleOperation(), ENTRY_POINT_ADDRESS]],
    ['eth_sendRawTransaction', ['0x1234']],
    ['debug_bundler_dumpMempool', [ENTRY_POINT_ADDRESS]],
  ])('refuses %s with -32601 and never reaches the bundler', async (method, params) => {
    const { server, bundler } = await start()

    const response = await call(server, { jsonrpc: '2.0', id: 'x', method, params })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      jsonrpc: '2.0',
      id: 'x',
      error: { code: -32601, message: 'Method not allowed' },
    })
    expect(bundler.calls).toEqual([])
  })

  it('refuses a batch of requests with 400', async () => {
    const { server, bundler } = await start()

    const response = await call(server, [
      { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] },
      { jsonrpc: '2.0', id: 2, method: 'eth_chainId', params: [] },
    ])

    expect(response.status).toBe(400)
    expect(bundler.calls).toEqual([])
  })
})

describe('POST /bundler: bundler answers', () => {
  it('answers 503 when the bundler cannot be reached', async () => {
    const { server, bundler } = await start()
    bundler.answer = async () => {
      throw new BundlerUnreachableError()
    }

    const response = await call(server, {
      jsonrpc: '2.0',
      id: 9,
      method: 'eth_chainId',
      params: [],
    })

    expect(response.status).toBe(503)
    expect(response.body).toMatchObject({
      jsonrpc: '2.0',
      id: 9,
      error: { code: expect.any(Number) },
    })
  })

  it('returns the bundler error with the caller id and status 200', async () => {
    const { server, bundler } = await start()
    bundler.answer = async () => ({ error: { code: -32602, message: 'bad params from bundler' } })

    const response = await call(server, {
      jsonrpc: '2.0',
      id: 5,
      method: 'eth_chainId',
      params: [],
    })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      jsonrpc: '2.0',
      id: 5,
      error: { code: -32602, message: 'bad params from bundler' },
    })
  })
})

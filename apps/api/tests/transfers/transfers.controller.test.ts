import type { Server } from 'node:http'
import {
  ENTRY_POINT_ADDRESS,
  encodeInitData,
  FACTORY_ADDRESS,
  getOperationHash,
} from '@passkey-wallet/shared'
import request from 'supertest'
import { type Address, zeroAddress } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { afterEach, describe, expect, it } from 'vitest'
import { BundlerUnreachableError, type JsonRpcResponse } from '../../src/bundler/bundler.service.ts'
import { findTransfer } from '../../src/db/transfers.ts'
import { closeApps, startApp } from '../helpers/app.ts'
import { barrier, FakeBundler, FakeChain } from '../helpers/fakes.ts'
import {
  executeCalldata,
  newPasskey,
  type Passkey,
  rpcForm,
  signOperation,
  transfer,
  wrongChecksum,
} from '../helpers/operations.ts'

// The wallet's address, as the fake chain predicts it. Lower case, as the API stores it.
const WALLET = `0x${'ab'.repeat(20)}` as Address
const ELSEWHERE = `0x${'12'.repeat(20)}` as Address
const RECIPIENT = `0x${'00'.repeat(19)}cc` as Address
const OTHER_RECIPIENT = `0x${'00'.repeat(19)}dd` as Address
const ELSEWHERE_RECIPIENT = `0x${'00'.repeat(19)}ee` as Address
const TRANSACTION_HASH = `0x${'cd'.repeat(32)}`

afterEach(closeApps)

// A fresh app, with the wallet saved through POST /wallets. The fake chain and bundler are replaced.
async function start() {
  const chain = new FakeChain(WALLET)
  const bundler = new FakeBundler()
  const { server, db } = await startApp({ chain, bundler })
  const passkey = newPasskey()
  const saved = await request(server)
    .post('/wallets')
    .send({ passkeyId: 'passkey-1', publicKeyX: passkey.x, publicKeyY: passkey.y })
  expect(saved.status).toBe(201)
  return { server, db, chain, bundler, passkey }
}

// A plain transfer from the wallet, signed by the given passkey (the wallet's own by default).
function signedTransfer(
  signer: Passkey,
  options: { sender?: Address; nonce?: bigint; to?: Address; deployWith?: Passkey } = {},
): UserOperation<'0.9'> {
  return signOperation(transfer({ sender: WALLET, ...options }), signer)
}

// Posts a signed operation in the JSON-RPC hex form that the page sends.
function post(server: Server, operation: UserOperation<'0.9'>) {
  return postRpc(server, rpcForm(operation))
}

// Posts a request body as it is, so a test can change the hex form or add a field.
function postRpc(server: Server, rpcOperation: Record<string, unknown>) {
  return request(server).post('/transfers').send({ operation: rpcOperation })
}

function get(server: Server, hash: string) {
  return request(server).get(`/transfers/${hash}`)
}

// Makes the bundler answer receipt checks. The answer gets the hash that was asked about.
function answerReceipts(bundler: FakeBundler, answer: (hash: string) => JsonRpcResponse) {
  const defaults = bundler.answer
  bundler.answer = async (method, params) =>
    method === 'eth_getUserOperationReceipt' ? answer(String(params[0])) : defaults(method, params)
}

// A receipt for the given operation hash. By default it is for the hash that was asked about.
const receiptOf = (success: boolean, userOpHash: string): JsonRpcResponse => ({
  result: { userOpHash, success, receipt: { transactionHash: TRANSACTION_HASH } },
})

describe('POST /transfers: accepted transfers', () => {
  it('accepts a valid transfer with 202 and sends it once to our EntryPoint', async () => {
    const { server, bundler, passkey } = await start()
    const operation = signedTransfer(passkey)

    const response = await post(server, operation)

    expect(response.status).toBe(202)
    expect(response.body).toEqual({ hash: getOperationHash(operation), status: 'pending' })
    expect(bundler.sentOperations()).toEqual([
      { method: 'eth_sendUserOperation', params: [rpcForm(operation), ENTRY_POINT_ADDRESS] },
    ])
    const status = await get(server, response.body.hash)
    expect(status.body).toEqual({ hash: response.body.hash, status: 'pending' })
  })

  it('answers the same signed operation with 200 and does not send it again', async () => {
    const { server, bundler, passkey } = await start()
    const operation = signedTransfer(passkey)
    const first = await post(server, operation)

    const second = await post(server, operation)

    expect(second.status).toBe(200)
    expect(second.body).toEqual(first.body)
    expect(bundler.sentOperations()).toHaveLength(1)
  })

  it('sends the same signed operation only once when two copies arrive at the same time', async () => {
    const { server, chain, bundler, passkey } = await start()
    // Both copies pass every check before either saves, so the second one loses on the insert.
    chain.gate = barrier(2)
    const operation = signedTransfer(passkey)

    const [a, b] = await Promise.all([post(server, operation), post(server, operation)])

    expect([a.status, b.status].sort()).toEqual([200, 202])
    expect(a.body.hash).toBe(b.body.hash)
    expect(a.body.hash).toBe(getOperationHash(operation))
    expect(bundler.sentOperations()).toHaveLength(1)
  })

  it('accepts the first transfer of a new wallet with our factory and its factory data', async () => {
    const { server, bundler, passkey } = await start()
    const operation = signedTransfer(passkey, { deployWith: passkey })
    expect(operation.factory).toBe(FACTORY_ADDRESS)

    const response = await post(server, operation)

    expect(response.status).toBe(202)
    expect(bundler.sentOperations()).toHaveLength(1)
  })
})

describe('POST /transfers: addresses with a wrong checksum', () => {
  it('accepts an operation whose sender has a wrong checksum, with the same hash', async () => {
    const { server, bundler, passkey } = await start()
    const operation = signedTransfer(passkey)

    const response = await postRpc(server, { ...rpcForm(operation), sender: wrongChecksum(WALLET) })

    expect(response.status).toBe(202)
    expect(response.body.hash).toBe(getOperationHash(operation))
    expect(bundler.sentOperations()[0]?.params[0]).toMatchObject({ sender: WALLET })
  })

  it('accepts a first operation whose factory has a wrong checksum, with the same hash', async () => {
    const { server, bundler, passkey } = await start()
    const operation = signedTransfer(passkey, { deployWith: passkey })

    const response = await postRpc(server, {
      ...rpcForm(operation),
      factory: wrongChecksum(FACTORY_ADDRESS),
    })

    expect(response.status).toBe(202)
    expect(response.body.hash).toBe(getOperationHash(operation))
    expect(bundler.sentOperations()).toHaveLength(1)
  })
})

describe('POST /transfers: refused before anything is saved', () => {
  it('refuses an unknown sender with 404', async () => {
    const { server, bundler, passkey } = await start()

    const response = await post(server, signedTransfer(passkey, { sender: ELSEWHERE }))

    expect(response.status).toBe(404)
    expect(bundler.calls).toEqual([])
  })

  it('refuses an operation signed by another key, stores nothing and sends nothing', async () => {
    const { server, bundler } = await start()
    const operation = signedTransfer(newPasskey())

    const response = await post(server, operation)

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('The passkey signature is not valid')
    expect(bundler.calls).toEqual([])
    expect((await get(server, getOperationHash(operation))).status).toBe(404)
  })

  it('refuses an operation that was changed after it was signed', async () => {
    const { server, bundler, passkey } = await start()
    const signed = rpcForm(signedTransfer(passkey, { to: RECIPIENT }))
    const changedTo = rpcForm(transfer({ sender: WALLET, to: OTHER_RECIPIENT }))

    const response = await postRpc(server, { ...signed, callData: changedTo.callData })

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('The passkey signature is not valid')
    expect(bundler.calls).toEqual([])
  })
})

describe('POST /transfers: only one plain ETH transfer', () => {
  const other = newPasskey()

  it.each<[string, (passkey: Passkey) => UserOperation<'0.9'>]>([
    [
      'a batch with two calls',
      (passkey) =>
        signOperation(
          {
            ...transfer({ sender: WALLET }),
            callData: executeCalldata([
              { to: RECIPIENT, value: 1n, data: '0x' },
              { to: RECIPIENT, value: 1n, data: '0x' },
            ]),
          },
          passkey,
        ),
    ],
    [
      'a call with data',
      (passkey) =>
        signOperation(
          {
            ...transfer({ sender: WALLET }),
            callData: executeCalldata([{ to: RECIPIENT, value: 1n, data: '0x1234' }]),
          },
          passkey,
        ),
    ],
    ['a value of 0', (passkey) => signOperation(transfer({ sender: WALLET, value: 0n }), passkey)],
    [
      'the zero address as recipient',
      (passkey) => signOperation(transfer({ sender: WALLET, to: zeroAddress }), passkey),
    ],
    [
      'another function of the wallet',
      (passkey) =>
        signOperation(
          { ...transfer({ sender: WALLET }), callData: encodeInitData(passkey.x, passkey.y) },
          passkey,
        ),
    ],
    [
      'a factory that is not ours',
      (passkey) =>
        signOperation(
          { ...transfer({ sender: WALLET, deployWith: passkey }), factory: ELSEWHERE },
          passkey,
        ),
    ],
    [
      'our factory with the factory data of another key',
      (passkey) => signOperation(transfer({ sender: WALLET, deployWith: other }), passkey),
    ],
  ])('refuses %s with 400 and sends nothing', async (_name, build) => {
    const { server, bundler, passkey } = await start()

    const response = await post(server, build(passkey))

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('Only a plain ETH transfer built by this app is accepted')
    expect(bundler.calls).toEqual([])
  })

  it('refuses a paymaster field with 400 and sends nothing', async () => {
    const { server, bundler, passkey } = await start()

    const response = await postRpc(server, {
      ...rpcForm(signedTransfer(passkey)),
      paymaster: ELSEWHERE,
      paymasterVerificationGasLimit: '0x1',
      paymasterPostOpGasLimit: '0x1',
    })

    expect(response.status).toBe(400)
    expect(bundler.calls).toEqual([])
  })

  it('refuses a field that the schema does not know with 400 and sends nothing', async () => {
    const { server, bundler, passkey } = await start()

    const response = await postRpc(server, {
      ...rpcForm(signedTransfer(passkey)),
      authorization: { address: ELSEWHERE },
    })

    expect(response.status).toBe(400)
    expect(bundler.calls).toEqual([])
  })
})

describe('POST /transfers: bundler error codes', () => {
  it.each([-32500, -32508, -32521, -32602])(
    'marks the transfer failed with 422 when the bundler refuses it with code %i',
    async (code) => {
      const { server, bundler, passkey } = await start()
      bundler.answer = async (method) =>
        method === 'eth_sendUserOperation'
          ? { error: { code, message: 'refused by validation' } }
          : { result: null }

      const response = await post(server, signedTransfer(passkey, { to: RECIPIENT }))

      expect(response.status).toBe(422)
      expect(response.body.status).toBe('failed')
    },
  )

  it.each([-32603, -32000])(
    'keeps the transfer pending with 202 when the bundler answers with code %i, and never resends',
    async (code) => {
      const { server, bundler, passkey } = await start()
      bundler.answer = async (method) =>
        method === 'eth_sendUserOperation'
          ? { error: { code, message: 'not a refusal' } }
          : { result: null }

      const response = await post(server, signedTransfer(passkey, { to: RECIPIENT }))
      expect(response.status).toBe(202)
      expect(response.body.status).toBe('pending')

      const next = await post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT }))
      expect(next.status).toBe(409)
      expect(bundler.sentOperations()).toHaveLength(1)
    },
  )
})

// A transfer refused with -32500 (failed), then the chain moves to nonce 1.
async function refusedFirst() {
  const context = await start()
  const { bundler, passkey, server } = context
  const accept = bundler.answer
  bundler.answer = async (method, params) =>
    method === 'eth_sendUserOperation'
      ? { error: { code: -32500, message: "AA21 didn't pay prefund" } }
      : accept(method, params)
  const refused = signedTransfer(passkey, { to: RECIPIENT, nonce: 0n })
  const response = await post(server, refused)
  expect(response.status).toBe(422)
  bundler.answer = accept
  context.chain.nonce = 1n
  return { ...context, refused, refusedHash: getOperationHash(refused) }
}

describe('POST /transfers: an earlier refused transfer that went through', () => {
  it('refuses a new transfer with 409 and records the receipt that says it went through', async () => {
    const { server, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))

    const next = await post(server, signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT }))

    expect(next.status).toBe(409)
    expect(next.body.message).toBe(
      'An earlier transfer from this wallet went through; check its status before sending again',
    )
    expect(bundler.sentOperations()).toHaveLength(1)

    const status = await get(server, refusedHash)
    expect(status.body).toEqual({
      hash: refusedHash,
      status: 'succeeded',
      transactionHash: TRANSACTION_HASH,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${TRANSACTION_HASH}`,
    })
  })

  it('records an earlier refused transfer that was executed and reverted, and refuses with 409', async () => {
    const { server, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) => receiptOf(false, hash))

    const next = await post(server, signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT }))
    expect(next.status).toBe(409)

    const status = await get(server, refusedHash)
    expect(status.body).toEqual({
      hash: refusedHash,
      status: 'failed',
      transactionHash: TRANSACTION_HASH,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${TRANSACTION_HASH}`,
      failureReason: 'The transfer was executed but reverted',
    })
  })

  it('accepts the new transfer when the earlier one has no receipt', async () => {
    const { server, bundler, passkey } = await refusedFirst()
    answerReceipts(bundler, () => ({ result: null }))

    const next = await post(server, signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT }))

    expect(next.status).toBe(202)
    expect(bundler.sentOperations()).toHaveLength(2)
  })

  it('stores nothing and answers 503 when the bundler cannot be asked for the receipt', async () => {
    const { server, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, () => {
      throw new BundlerUnreachableError()
    })
    const next = signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT })

    const response = await post(server, next)

    expect(response.status).toBe(503)
    expect(bundler.sentOperations()).toHaveLength(1)
    expect((await get(server, getOperationHash(next))).status).toBe(404)
    expect((await get(server, refusedHash)).body.status).toBe('failed')
  })
})

describe('POST /transfers: an earlier transfer whose receipt is unclear', () => {
  it.each<[string, JsonRpcResponse]>([
    ['a JSON-RPC error', { error: { code: -32603, message: 'internal' } }],
    ['a malformed result', { result: { foo: 1 } }],
    ['a receipt for another operation', receiptOf(true, `0x${'66'.repeat(32)}`)],
  ])('answers 503 with %s, saves nothing and sends nothing', async (_name, unclear) => {
    const { server, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, () => unclear)
    const next = signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT })

    const response = await post(server, next)

    expect(response.status).toBe(503)
    expect(bundler.sentOperations()).toHaveLength(1)
    expect((await get(server, getOperationHash(next))).status).toBe(404)
    expect((await get(server, refusedHash)).body.status).toBe('failed')
  })
})

describe('POST /transfers: the refused transfer is stored, so it cannot be sent again', () => {
  it('answers the same signed transfer with its stored refusal, and sends it nowhere', async () => {
    const { server, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) =>
      hash === refusedHash ? receiptOf(true, hash) : { result: null },
    )
    const next = signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT })

    expect((await post(server, next)).status).toBe(409)
    const again = await post(server, next)

    expect(again.status).toBe(200)
    expect(again.body).toEqual({
      hash: getOperationHash(next),
      status: 'failed',
      failureReason:
        'An earlier transfer from this wallet went through; check its status before sending again',
    })
    expect(bundler.sentOperations()).toHaveLength(1)
  })

  it('treats a stored refusal with no receipt as no receipt for a later transfer', async () => {
    const { server, chain, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) =>
      hash === refusedHash ? receiptOf(true, hash) : { result: null },
    )
    const refused = signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT })
    expect((await post(server, refused)).status).toBe(409)
    chain.nonce = 2n
    const later = signedTransfer(passkey, { nonce: 2n, to: ELSEWHERE_RECIPIENT })

    const response = await post(server, later)

    expect(response.status).toBe(202)
    const asked = bundler.calls.filter((call) => call.method === 'eth_getUserOperationReceipt')
    expect(asked.map((call) => call.params[0])).toContain(getOperationHash(refused))
    expect(bundler.sentOperations()).toHaveLength(2)
  })
})

describe('POST /transfers: the earlier-refusal check records what it finds', () => {
  it('records the late receipt in the database when the new transfer is refused', async () => {
    const { server, db, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))

    const next = await post(server, signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT }))
    expect(next.status).toBe(409)

    const row = await findTransfer(db, refusedHash)
    expect(row?.status).toBe('succeeded')
    expect(row?.transactionHash).toBe(TRANSACTION_HASH)
  })
})

describe('GET /transfers/:hash: a failed transfer with no receipt is re-checked on its own', () => {
  it('reports succeeded once the receipt of a refused transfer appears', async () => {
    const { server, bundler, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))

    const response = await get(server, refusedHash)

    expect(response.body).toEqual({
      hash: refusedHash,
      status: 'succeeded',
      transactionHash: TRANSACTION_HASH,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${TRANSACTION_HASH}`,
    })
  })
})

describe('POST /transfers: the earlier-refusal check is all or nothing', () => {
  it('saves nothing when the refused transfer cannot be stored, so a retry is refused the same way', async () => {
    const { server, db, bundler, passkey, refusedHash } = await refusedFirst()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))
    // Storage fails for the refused transfer only, as a database outage would: a trigger that
    // rejects that row. The trigger is removed afterwards, which is storage working again.
    await db.execute(
      "CREATE FUNCTION refuse_storage() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'storage is down'; END; $$",
    )
    await db.execute(
      "CREATE TRIGGER refuse_storage BEFORE INSERT ON transfers FOR EACH ROW WHEN (NEW.failure_reason LIKE 'An earlier%') EXECUTE FUNCTION refuse_storage()",
    )
    const next = signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT })

    const failed = await post(server, next)

    expect(failed.status).toBe(500)
    const earlier = await findTransfer(db, refusedHash)
    expect(earlier?.status).toBe('failed')
    expect(earlier?.transactionHash).toBeNull()
    expect(await findTransfer(db, getOperationHash(next))).toBeUndefined()

    await db.execute('DROP TRIGGER refuse_storage ON transfers')
    const retry = await post(server, next)

    expect(retry.status).toBe(409)
    expect(retry.body.message).toBe(
      'An earlier transfer from this wallet went through; check its status before sending again',
    )
    expect(bundler.sentOperations()).toHaveLength(1)
  })
})

describe('GET /transfers/:hash: receipts are matched to their operation', () => {
  it.each([true, false])(
    'ignores a receipt for another operation (success %s): the transfer stays pending and the wallet stays busy',
    async (success) => {
      const chain = new FakeChain(WALLET)
      const bundler = new FakeBundler()
      const { server } = await startApp({ chain, bundler })
      const passkey = newPasskey()
      await request(server)
        .post('/wallets')
        .send({ passkeyId: 'passkey-1', publicKeyX: passkey.x, publicKeyY: passkey.y })
      const sent = await post(server, signedTransfer(passkey, { to: RECIPIENT }))
      expect(sent.status).toBe(202)
      answerReceipts(bundler, () => receiptOf(success, '0x' + '55'.repeat(32)))

      const status = await get(server, sent.body.hash)
      expect(status.body).toEqual({ hash: sent.body.hash, status: 'pending' })

      const next = await post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT }))
      expect(next.status).toBe(409)
    },
  )
})

describe('POST /transfers: nonce and open transfers', () => {
  it('refuses a second, different transfer while one is open with 409 and sends nothing more', async () => {
    const { server, bundler, passkey } = await start()
    const first = await post(server, signedTransfer(passkey, { to: RECIPIENT }))
    expect(first.status).toBe(202)

    const second = await post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT }))

    expect(second.status).toBe(409)
    expect(second.body.message).toBe('This wallet already has a transfer in progress')
    expect(bundler.sentOperations()).toHaveLength(1)
  })

  it('lets exactly one of two different transfers through when they arrive at the same time', async () => {
    const { server, chain, bundler, passkey } = await start()
    // Both transfers pass every check before either saves, so the second one loses on the insert.
    chain.gate = barrier(2)

    const responses = await Promise.all([
      post(server, signedTransfer(passkey, { to: RECIPIENT })),
      post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT })),
    ])

    expect(responses.map((response) => response.status).sort()).toEqual([202, 409])
    expect(bundler.sentOperations()).toHaveLength(1)
  })

  it('refuses a nonce that is not the current one with 409, and stores nothing', async () => {
    const { server, chain, bundler, passkey } = await start()
    chain.nonce = 1n
    const operation = signedTransfer(passkey, { nonce: 0n })

    const response = await post(server, operation)

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('The nonce is not current')
    expect(bundler.calls).toEqual([])
    expect((await get(server, getOperationHash(operation))).status).toBe(404)
  })

  it('answers 503 and stores nothing when the chain cannot be asked for the nonce', async () => {
    const { server, chain, bundler, passkey } = await start()
    chain.nonceFails = true
    const operation = signedTransfer(passkey)

    const response = await post(server, operation)

    expect(response.status).toBe(503)
    expect(bundler.calls).toEqual([])
    expect((await get(server, getOperationHash(operation))).status).toBe(404)
  })
})

describe('POST /transfers: bundler answers', () => {
  it('stores the transfer as failed when the bundler refuses it, and frees the wallet', async () => {
    const { server, bundler, passkey } = await start()
    const defaults = bundler.answer
    bundler.answer = async (method, params) =>
      method === 'eth_sendUserOperation'
        ? { error: { code: -32500, message: "AA21 didn't pay prefund" } }
        : defaults(method, params)
    const refused = signedTransfer(passkey, { to: RECIPIENT })

    const response = await post(server, refused)

    expect(response.status).toBe(422)
    expect(response.body).toEqual({
      hash: getOperationHash(refused),
      status: 'failed',
      failureReason: "AA21 didn't pay prefund",
    })

    bundler.answer = defaults
    const again = await post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT }))
    expect(again.status).toBe(202)
    expect(bundler.sentOperations()).toHaveLength(2)
  })

  it('keeps the transfer pending and never resends it when the bundler cannot be reached', async () => {
    const { server, bundler, passkey } = await start()
    bundler.answer = async (method, _params) => {
      if (method === 'eth_sendUserOperation') throw new BundlerUnreachableError()
      return { result: null }
    }

    const response = await post(server, signedTransfer(passkey, { to: RECIPIENT }))
    expect(response.status).toBe(202)
    expect(response.body.status).toBe('pending')

    const next = await post(server, signedTransfer(passkey, { to: OTHER_RECIPIENT }))
    expect(next.status).toBe(409)
    expect(bundler.sentOperations()).toHaveLength(1)
  })
})

describe('GET /transfers/:hash', () => {
  // Sends one transfer from a new app and returns the app with the transfer's hash.
  async function sendOne() {
    const context = await start()
    const operation = signedTransfer(context.passkey)
    const sent = await post(context.server, operation)
    expect(sent.status).toBe(202)
    return { ...context, hash: sent.body.hash as string }
  }

  it('reports succeeded with the transaction and an Etherscan link once the receipt says so', async () => {
    const { server, bundler, hash } = await sendOne()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))

    const response = await get(server, hash)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      hash,
      status: 'succeeded',
      transactionHash: TRANSACTION_HASH,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${TRANSACTION_HASH}`,
    })
  })

  it('reports failed for a receipt that says the transfer reverted, and keeps the transaction', async () => {
    const { server, bundler, hash } = await sendOne()
    answerReceipts(bundler, (hash) => receiptOf(false, hash))

    const response = await get(server, hash)

    expect(response.body).toEqual({
      hash,
      status: 'failed',
      transactionHash: TRANSACTION_HASH,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${TRANSACTION_HASH}`,
      failureReason: 'The transfer was executed but reverted',
    })
  })

  it('stays pending while the bundler has no receipt yet', async () => {
    const { server, bundler, hash } = await sendOne()
    answerReceipts(bundler, () => ({ result: null }))

    const response = await get(server, hash)

    expect(response.body).toEqual({ hash, status: 'pending' })
  })

  it('returns the stored status when the bundler is down during the check', async () => {
    const { server, bundler, hash } = await sendOne()
    answerReceipts(bundler, () => {
      throw new BundlerUnreachableError()
    })

    const response = await get(server, hash)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ hash, status: 'pending' })
  })

  it('lets the wallet send again with the next nonce after a transfer succeeded', async () => {
    const { server, chain, bundler, passkey, hash } = await sendOne()
    answerReceipts(bundler, (hash) => receiptOf(true, hash))
    expect((await get(server, hash)).body.status).toBe('succeeded')
    chain.nonce = 1n

    const next = await post(server, signedTransfer(passkey, { nonce: 1n, to: OTHER_RECIPIENT }))

    expect(next.status).toBe(202)
    expect(bundler.sentOperations()).toHaveLength(2)
  })

  it('answers 404 for an unknown hash and 400 for a malformed one', async () => {
    const { server } = await start()

    expect((await get(server, `0x${'99'.repeat(32)}`)).status).toBe(404)
    expect((await get(server, '0x1234')).status).toBe(400)
  })
})

describe('POST /transfers: rate limit', () => {
  it('answers 429 to the 11th request within a minute', async () => {
    const { server, passkey } = await start()
    const operation = signedTransfer(passkey, { sender: ELSEWHERE })

    for (let i = 0; i < 10; i++) {
      expect((await post(server, operation)).status).not.toBe(429)
    }
    expect((await post(server, operation)).status).toBe(429)
  })
})

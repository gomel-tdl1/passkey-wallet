import { getOperationHash } from '@passkey-wallet/shared'
import { type Hex, numberToHex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import type { RpcOperation } from '@/entities/transfer/model/rpcOperation.ts'
import type { TransferView } from '@/entities/transfer/model/transferView.ts'
import { stubFetch } from './fetch.ts'
import { jsonResponse } from './responses.ts'

// What the fake bundler answers. Tests check that the page sends what buildOperation builds, so the
// fee and gas values are fixed here.
export const FAST_FEES = { maxFeePerGas: 3_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }
export const ESTIMATED_GAS = {
  callGasLimit: 120_000n,
  verificationGasLimit: 600_000n,
  preVerificationGas: 60_000n,
}

// An answer from POST /api/transfers: a status with the API's message, or a network failure.
export type PostAnswer = { status: number; message?: string } | Error

export type FakeTransferApi = {
  fetch: ReturnType<typeof stubFetch>
  posts: RpcOperation[]
  bundlerMethods: string[]
}

// The page's JSON-RPC hex form, read back into an operation the way the API reads it.
export function operationFromRpc(rpc: RpcOperation): UserOperation<'0.9'> {
  const operation: UserOperation<'0.9'> = {
    sender: rpc.sender,
    nonce: BigInt(rpc.nonce),
    callData: rpc.callData,
    callGasLimit: BigInt(rpc.callGasLimit),
    verificationGasLimit: BigInt(rpc.verificationGasLimit),
    preVerificationGas: BigInt(rpc.preVerificationGas),
    maxFeePerGas: BigInt(rpc.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(rpc.maxPriorityFeePerGas),
    signature: rpc.signature,
  }
  if (rpc.factory !== undefined && rpc.factoryData !== undefined) {
    operation.factory = rpc.factory
    operation.factoryData = rpc.factoryData
  }
  return operation
}

const TRANSFER_PATH = /^\/api\/transfers\/(0x[0-9a-f]{64})$/

function feeTier() {
  return {
    maxFeePerGas: numberToHex(FAST_FEES.maxFeePerGas),
    maxPriorityFeePerGas: numberToHex(FAST_FEES.maxPriorityFeePerGas),
  }
}

function bundlerResult(method: string): unknown {
  if (method === 'pimlico_getUserOperationGasPrice') {
    return { slow: feeTier(), standard: feeTier(), fast: feeTier() }
  }
  return {
    callGasLimit: numberToHex(ESTIMATED_GAS.callGasLimit),
    verificationGasLimit: numberToHex(ESTIMATED_GAS.verificationGasLimit),
    preVerificationGas: numberToHex(ESTIMATED_GAS.preVerificationGas),
  }
}

// Replaces fetch with a fake API for one test. POST /api/transfers answers from postAnswers, one per
// call, and then 202. A 202 stores the transfer as pending. GET /api/transfers/:hash answers from
// statusOf, or from what was stored.
export type FakeApiOptions = {
  postAnswers?: PostAnswer[]
  statusOf?: (hash: Hex) => TransferView | undefined
}

export function installFakeTransferApi(options: FakeApiOptions = {}): FakeTransferApi {
  const fetchMock = stubFetch()
  const posts: RpcOperation[] = []
  const bundlerMethods: string[] = []
  const stored = new Map<Hex, TransferView>()
  const postAnswers = [...(options.postAnswers ?? [])]

  function answerPost(body: { operation: RpcOperation }) {
    posts.push(body.operation)
    const answer = postAnswers.shift() ?? { status: 202 }
    if (answer instanceof Error) throw answer
    if (answer.status !== 202) {
      return jsonResponse(answer.status, { message: answer.message ?? 'refused' })
    }
    const hash = getOperationHash(operationFromRpc(body.operation))
    const view: TransferView = { hash, status: 'pending' }
    stored.set(hash, view)
    return jsonResponse(202, view)
  }

  function answerStatus(hash: Hex) {
    const view = options.statusOf?.(hash) ?? stored.get(hash)
    if (!view) return jsonResponse(404, { message: 'No transfer has this hash' })
    return jsonResponse(200, view)
  }

  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    if (url === '/api/bundler') {
      const body = JSON.parse(String(init?.body)) as { id: number; method: string }
      bundlerMethods.push(body.method)
      return jsonResponse(200, { jsonrpc: '2.0', id: body.id, result: bundlerResult(body.method) })
    }
    if (url === '/api/transfers' && method === 'POST') {
      return answerPost(JSON.parse(String(init?.body)) as { operation: RpcOperation })
    }
    const hash = TRANSFER_PATH.exec(url)?.[1]
    if (hash && method === 'GET') return answerStatus(hash as Hex)
    throw new Error(`The fake API has no answer for ${method} ${url}`)
  })

  return { fetch: fetchMock, posts, bundlerMethods }
}

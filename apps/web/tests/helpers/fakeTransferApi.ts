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

// An answer from POST /api/transfers. 202 and 200 store the transfer with the given status (pending
// by default). Any other status is refused with the message. A network failure is an Error.
export type FakePostAnswer =
  | { status: 202 | 200; view?: TransferView['status'] }
  | { status: number; message?: string }
  | Error

export type FakeApiOptions = {
  postAnswers?: FakePostAnswer[]
  statusOf?: (hash: Hex) => TransferView | undefined
  // When true, the bundler's gas estimate answers with a JSON-RPC error, as a reverted call does.
  estimateFails?: boolean
  // After this many bundler answers, the bundler never answers again.
  bundlerAnswersBeforeHang?: number
}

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
const JSON_RPC_REVERTED = -32500

function feeTier() {
  return {
    maxFeePerGas: numberToHex(FAST_FEES.maxFeePerGas),
    maxPriorityFeePerGas: numberToHex(FAST_FEES.maxPriorityFeePerGas),
  }
}

function gasEstimate() {
  return {
    callGasLimit: numberToHex(ESTIMATED_GAS.callGasLimit),
    verificationGasLimit: numberToHex(ESTIMATED_GAS.verificationGasLimit),
    preVerificationGas: numberToHex(ESTIMATED_GAS.preVerificationGas),
  }
}

// Replaces fetch with a fake API for one test. Options are read at each call, so a test can change
// them while the page runs.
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
    if (answer.status !== 202 && answer.status !== 200) {
      return jsonResponse(answer.status, { message: answer.message ?? 'refused' })
    }
    const hash = getOperationHash(operationFromRpc(body.operation))
    const view: TransferView = { hash, status: answer.view ?? 'pending' }
    stored.set(hash, view)
    return jsonResponse(answer.status, view)
  }

  function answerStatus(hash: Hex) {
    const view = options.statusOf?.(hash) ?? stored.get(hash)
    if (!view) return jsonResponse(404, { message: 'No transfer has this hash' })
    return jsonResponse(200, view)
  }

  function answerBundler(body: { id: number; method: string }) {
    bundlerMethods.push(body.method)
    if (
      options.bundlerAnswersBeforeHang !== undefined &&
      bundlerMethods.length > options.bundlerAnswersBeforeHang
    ) {
      return new Promise<Response>(() => {})
    }
    if (body.method === 'eth_estimateUserOperationGas' && options.estimateFails) {
      const error = { code: JSON_RPC_REVERTED, message: 'execution reverted' }
      return jsonResponse(400, { jsonrpc: '2.0', id: body.id, error })
    }
    const result =
      body.method === 'pimlico_getUserOperationGasPrice'
        ? { slow: feeTier(), standard: feeTier(), fast: feeTier() }
        : gasEstimate()
    return jsonResponse(200, { jsonrpc: '2.0', id: body.id, result })
  }

  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    if (url === '/api/bundler') {
      return answerBundler(JSON.parse(String(init?.body)) as { id: number; method: string })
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

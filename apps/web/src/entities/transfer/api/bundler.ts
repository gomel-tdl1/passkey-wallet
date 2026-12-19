import { ENTRY_POINT_ADDRESS } from '@passkey-wallet/shared'
import { ApiError, UnexpectedResponseError } from '@/shared/api/index.ts'
import {
  type GasLimits,
  type GasPrice,
  parseGasEstimate,
  parseGasPrice,
} from '../model/bundlerAnswers.ts'
import { readField } from '../model/readField.ts'
import type { RpcOperation } from '../model/rpcOperation.ts'

const JSON_RPC_VERSION = '2.0'
// Each call waits for its own answer, so one id is enough for every call.
const JSON_RPC_ID = 1

// Sends one JSON-RPC call through the API, which allows only the calls the page needs.
async function callBundler(method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch('/api/bundler', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: JSON_RPC_VERSION, id: JSON_RPC_ID, method, params }),
  })
  if (!response.ok) throw new ApiError(response.status)
  const result = readField(await response.json(), 'result')
  if (result === undefined) throw new UnexpectedResponseError()
  return result
}

export async function fetchGasPrice(): Promise<GasPrice> {
  const price = parseGasPrice(await callBundler('pimlico_getUserOperationGasPrice', []))
  if (!price) throw new UnexpectedResponseError()
  return price
}

// The bundler simulates the operation and returns the gas limits to set on it.
export async function estimateGas(operation: RpcOperation): Promise<GasLimits> {
  const answer = await callBundler('eth_estimateUserOperationGas', [operation, ENTRY_POINT_ADDRESS])
  const estimate = parseGasEstimate(answer)
  if (!estimate) throw new UnexpectedResponseError()
  return estimate
}

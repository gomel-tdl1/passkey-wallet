import { ApiError, UnexpectedResponseError } from '@/shared/api/index.ts'
import type { RpcOperation } from '../model/rpcOperation.ts'
import { parseTransferView, type TransferView } from '../model/transferView.ts'

// The API's statuses for POST /transfers that mean the transfer was not sent, and so the page can
// sign a new one. Anything else (a server error, or no answer) leaves the outcome unknown.
export const HTTP_BAD_REQUEST = 400
export const HTTP_NOT_FOUND = 404
export const HTTP_CONFLICT = 409
export const HTTP_UNPROCESSABLE = 422
const REFUSED_STATUSES: readonly number[] = [
  HTTP_BAD_REQUEST,
  HTTP_NOT_FOUND,
  HTTP_CONFLICT,
  HTTP_UNPROCESSABLE,
]

export type PostAnswer =
  { kind: 'accepted'; view: TransferView } | { kind: 'refused'; status: number }

// Sends a signed operation. Throws when the outcome is unknown: a network error, a server error, or
// an answer that is not a transfer. The caller must then not sign again.
export async function postTransfer(operation: RpcOperation): Promise<PostAnswer> {
  const response = await fetch('/api/transfers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ operation }),
  })
  if (REFUSED_STATUSES.includes(response.status)) {
    return { kind: 'refused', status: response.status }
  }
  if (!response.ok) throw new ApiError(response.status)
  const view = parseTransferView(await response.json())
  if (!view) throw new UnexpectedResponseError()
  return { kind: 'accepted', view }
}

export async function getTransfer(hash: string): Promise<TransferView> {
  const response = await fetch(`/api/transfers/${hash}`)
  if (!response.ok) throw new ApiError(response.status)
  const view = parseTransferView(await response.json())
  if (!view) throw new UnexpectedResponseError()
  return view
}

import { Body, Controller, Inject, Post, Res } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { ENTRY_POINT_ADDRESS } from '@passkey-wallet/shared'
import { z } from 'zod'
import type { Database } from '../db/client.ts'
import { DATABASE } from '../db/database.token.ts'
import { findWalletByAddress } from '../db/wallets.ts'
import { BundlerService, BundlerUnreachableError } from './bundler.service.ts'

// The part of the Express response that the controller uses to choose the status code.
type StatusSetter = { status(code: number): unknown }

// JSON-RPC 2.0 error codes used here.
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603

const envelopeSchema = z.strictObject({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  // A missing params key means no parameters. viem sends eth_chainId that way.
  params: z.array(z.unknown()).optional(),
})

const addressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/)
const operationSenderSchema = z.object({ sender: addressSchema })

type Refusal = { code: number; message: string }

function rpcError(id: number | string | null, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

// The caller's id, when the body has one. A batch or a broken request has no usable id.
function idOf(body: unknown): number | string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const id = (body as { id?: unknown }).id
  return typeof id === 'number' || typeof id === 'string' ? id : null
}

// The only door to the bundler. It passes on the calls the page needs, for our EntryPoint and
// our wallets, and refuses everything else. Sending a transfer is POST /transfers only.
@Controller('bundler')
export class BundlerController {
  private readonly bundler: BundlerService
  private readonly db: Database

  constructor(@Inject(BundlerService) bundler: BundlerService, @Inject(DATABASE) db: Database) {
    this.bundler = bundler
    this.db = db
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async call(@Body() body: unknown, @Res({ passthrough: true }) response: StatusSetter) {
    const parsed = envelopeSchema.safeParse(body)
    if (!parsed.success) {
      response.status(400)
      return rpcError(idOf(body), INVALID_REQUEST, 'Invalid Request')
    }

    const request = parsed.data
    const params = request.params ?? []
    const refusal = await this.refusalOf(request.method, params)
    if (refusal) {
      response.status(400)
      return rpcError(request.id, refusal.code, refusal.message)
    }

    try {
      const answer = await this.bundler.request(request.method, params)
      response.status(200)
      return { jsonrpc: '2.0', id: request.id, ...answer }
    } catch (error) {
      if (!(error instanceof BundlerUnreachableError)) throw error
      response.status(503)
      return rpcError(request.id, INTERNAL_ERROR, 'The bundler could not be reached')
    }
  }

  private async refusalOf(method: string, params: unknown[]): Promise<Refusal | undefined> {
    switch (method) {
      case 'eth_chainId':
      case 'pimlico_getUserOperationGasPrice':
        return params.length === 0 ? undefined : invalidParams('This method takes no parameters')
      case 'eth_estimateUserOperationGas':
        return this.estimateRefusal(params)
      default:
        return { code: METHOD_NOT_FOUND, message: 'Method not allowed' }
    }
  }

  // Exactly [userOperation, entryPoint]: our EntryPoint, and a sender that is one of our wallets.
  private async estimateRefusal(params: unknown[]): Promise<Refusal | undefined> {
    if (params.length !== 2) {
      return invalidParams('The call takes the operation and the EntryPoint, and nothing else')
    }
    const [operation, entryPoint] = params
    if (
      typeof entryPoint !== 'string' ||
      entryPoint.toLowerCase() !== ENTRY_POINT_ADDRESS.toLowerCase()
    ) {
      return invalidParams('The EntryPoint is not the one this app uses')
    }

    const sender = operationSenderSchema.safeParse(operation)
    if (!sender.success) return invalidParams('The operation has no valid sender')
    const wallet = await findWalletByAddress(this.db, sender.data.sender)
    if (!wallet) return invalidParams('The sender is not a saved wallet')

    return undefined
  }
}

function invalidParams(message: string): Refusal {
  return { code: INVALID_PARAMS, message }
}

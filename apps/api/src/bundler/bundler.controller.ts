import { Body, Controller, HttpStatus, Inject, Post, Res } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { ENTRY_POINT_ADDRESS } from '@passkey-wallet/shared'
import { z } from 'zod'
import { addressSchema } from '../common/hex.schemas.ts'
import type { StatusSetter } from '../common/http.ts'
import { BUNDLER_CALLS_PER_MINUTE, perMinute } from '../common/rate-limits.ts'
import type { Database } from '../db/client.ts'
import { DATABASE } from '../db/database.token.ts'
import { findWalletByAddress } from '../db/wallets.ts'
import { BundlerService, BundlerUnreachableError } from './bundler.service.ts'
import {
  INTERNAL_ERROR,
  INVALID_PARAMS,
  INVALID_REQUEST,
  JSON_RPC_VERSION,
  METHOD_NOT_FOUND,
} from './json-rpc.ts'

const envelopeSchema = z.strictObject({
  jsonrpc: z.literal(JSON_RPC_VERSION),
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  // A missing params key means no parameters. viem sends eth_chainId that way.
  params: z.array(z.unknown()).optional(),
})

const operationSenderSchema = z.object({ sender: addressSchema })

// eth_estimateUserOperationGas takes [userOperation, entryPoint]. A third parameter would be state
// overrides, which the page never needs.
const ESTIMATE_PARAM_COUNT = 2

type Refusal = { code: number; message: string }

function rpcError(id: number | string | null, code: number, message: string) {
  return { jsonrpc: JSON_RPC_VERSION, id, error: { code, message } }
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
  @Throttle(perMinute(BUNDLER_CALLS_PER_MINUTE))
  async call(@Body() body: unknown, @Res({ passthrough: true }) response: StatusSetter) {
    const parsed = envelopeSchema.safeParse(body)
    if (!parsed.success) {
      response.status(HttpStatus.BAD_REQUEST)
      return rpcError(idOf(body), INVALID_REQUEST, 'Invalid Request')
    }

    const request = parsed.data
    const params = request.params ?? []
    const refusal = await this.refusalOf(request.method, params)
    if (refusal) {
      response.status(HttpStatus.BAD_REQUEST)
      return rpcError(request.id, refusal.code, refusal.message)
    }

    try {
      const answer = await this.bundler.request(request.method, params)
      response.status(HttpStatus.OK)
      return { jsonrpc: JSON_RPC_VERSION, id: request.id, ...answer }
    } catch (error) {
      if (!(error instanceof BundlerUnreachableError)) throw error
      response.status(HttpStatus.SERVICE_UNAVAILABLE)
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
    if (params.length !== ESTIMATE_PARAM_COUNT) {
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

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import {
  buildOperation,
  decodeTransfer,
  ENTRY_POINT_ADDRESS,
  encodeInitData,
  getOperationHash,
  verifyOperationSignature,
} from '@passkey-wallet/shared'
import { type Address, type Hex, zeroAddress } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { z } from 'zod'
import {
  BundlerService,
  BundlerUnreachableError,
  type JsonRpcResponse,
} from '../bundler/bundler.service.ts'
import { ChainService } from '../chain/chain.service.ts'
import type { Database } from '../db/client.ts'
import { DATABASE } from '../db/database.token.ts'
import { isUniqueViolation } from '../db/errors.ts'
import type { Transfer, Wallet } from '../db/schema.ts'
import {
  findOpenTransfer,
  findTransfer,
  insertPendingTransfer,
  markFailed,
  markSucceeded,
} from '../db/transfers.ts'
import { findWalletByAddress } from '../db/wallets.ts'
import type { RpcOperation } from './transfers.schemas.ts'

export const OPEN_TRANSFER_MESSAGE = 'This wallet already has a transfer in progress'
const NONCE_MESSAGE = 'The nonce is not current'
const PLAIN_TRANSFER_MESSAGE = 'Only a plain ETH transfer built by this app is accepted'
const SIGNATURE_MESSAGE = 'The passkey signature is not valid'
const REVERTED_MESSAGE = 'The transfer was executed but reverted'
const ETHERSCAN_TRANSACTION_URL = 'https://sepolia.etherscan.io/tx/'

// What the page sees about a transfer. Only what really happened is ever shown.
export type TransferView = {
  hash: string
  status: string
  transactionHash?: string
  etherscanUrl?: string
  failureReason?: string
}

export type SendResult = { httpStatus: 200 | 202 | 422; body: TransferView }

const receiptSchema = z.object({
  success: z.boolean(),
  receipt: z.object({ transactionHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }),
})

// The fields that the wallet's signed operation must carry exactly as a plain transfer does.
const COMPARED_FIELDS = [
  'sender',
  'nonce',
  'callData',
  'callGasLimit',
  'verificationGasLimit',
  'preVerificationGas',
  'maxFeePerGas',
  'maxPriorityFeePerGas',
  'factory',
  'factoryData',
] as const

function toView(transfer: Transfer): TransferView {
  const view: TransferView = { hash: transfer.hash, status: transfer.status }
  if (transfer.transactionHash) {
    view.transactionHash = transfer.transactionHash
    view.etherscanUrl = ETHERSCAN_TRANSACTION_URL + transfer.transactionHash
  }
  if (transfer.failureReason) view.failureReason = transfer.failureReason
  return view
}

function toOperation(rpc: RpcOperation): UserOperation<'0.9'> {
  const operation: UserOperation<'0.9'> = {
    sender: rpc.sender as Address,
    nonce: BigInt(rpc.nonce),
    callData: rpc.callData as Hex,
    callGasLimit: BigInt(rpc.callGasLimit),
    verificationGasLimit: BigInt(rpc.verificationGasLimit),
    preVerificationGas: BigInt(rpc.preVerificationGas),
    maxFeePerGas: BigInt(rpc.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(rpc.maxPriorityFeePerGas),
    signature: rpc.signature as Hex,
  }
  if (rpc.factory !== undefined && rpc.factoryData !== undefined) {
    operation.factory = rpc.factory as Address
    operation.factoryData = rpc.factoryData as Hex
  }
  return operation
}

function lowerCase(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value
}

// True only when the operation is one plain ETH transfer, built the way this app builds it. The
// operation is rebuilt from what it says, and every field except the signature must match.
function isPlainTransfer(operation: UserOperation<'0.9'>, wallet: Wallet): boolean {
  const call = decodeTransfer(operation.callData)
  if (!call || call.value === 0n || call.to === zeroAddress) return false

  const rebuilt = buildOperation({
    sender: operation.sender,
    nonce: operation.nonce,
    to: call.to,
    value: call.value,
    gas: {
      callGasLimit: operation.callGasLimit,
      verificationGasLimit: operation.verificationGasLimit,
      preVerificationGas: operation.preVerificationGas,
    },
    fees: {
      maxFeePerGas: operation.maxFeePerGas,
      maxPriorityFeePerGas: operation.maxPriorityFeePerGas,
    },
    deploy:
      operation.factory !== undefined
        ? { initData: encodeInitData(wallet.publicKeyX as Hex, wallet.publicKeyY as Hex) }
        : undefined,
  })

  return COMPARED_FIELDS.every((field) => lowerCase(operation[field]) === lowerCase(rebuilt[field]))
}

@Injectable()
export class TransfersService {
  private readonly db: Database
  private readonly chain: ChainService
  private readonly bundler: BundlerService

  constructor(
    @Inject(DATABASE) db: Database,
    @Inject(ChainService) chain: ChainService,
    @Inject(BundlerService) bundler: BundlerService,
  ) {
    this.db = db
    this.chain = chain
    this.bundler = bundler
  }

  // The checks run in this order. Only a transfer that passes all of them is saved, and only a
  // saved transfer is sent. The same signed operation is never sent twice.
  async send(rpc: RpcOperation): Promise<SendResult> {
    const operation = toOperation(rpc)
    const hash = getOperationHash(operation)

    const existing = await findTransfer(this.db, hash)
    if (existing) return { httpStatus: 200, body: toView(existing) }

    const wallet = await findWalletByAddress(this.db, operation.sender)
    if (!wallet) throw new NotFoundException('No wallet has this address')

    if (!isPlainTransfer(operation, wallet)) throw new BadRequestException(PLAIN_TRANSFER_MESSAGE)

    const publicKey = { x: wallet.publicKeyX as Hex, y: wallet.publicKeyY as Hex }
    if (!verifyOperationSignature(operation, publicKey)) {
      throw new BadRequestException(SIGNATURE_MESSAGE)
    }

    if (await findOpenTransfer(this.db, wallet.address)) {
      throw new ConflictException(OPEN_TRANSFER_MESSAGE)
    }

    if ((await this.nonceOf(operation.sender)) !== operation.nonce) {
      throw new ConflictException(NONCE_MESSAGE)
    }

    let transfer: Transfer
    try {
      transfer = await insertPendingTransfer(this.db, {
        hash,
        sender: wallet.address,
        nonce: operation.nonce,
        operation: rpc,
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      // Another request raced past the checks above. The same operation gets what is stored. A
      // different one loses to the open transfer.
      const stored = await findTransfer(this.db, hash)
      if (stored) return { httpStatus: 200, body: toView(stored) }
      throw new ConflictException(OPEN_TRANSFER_MESSAGE)
    }

    return this.deliver(transfer, rpc)
  }

  // Reads what really happened from the bundler's receipt. Anything the bundler does not confirm
  // leaves the stored status as it is.
  async find(hash: string): Promise<TransferView> {
    const stored = await findTransfer(this.db, hash.toLowerCase())
    if (!stored) throw new NotFoundException('No transfer has this hash')
    if (stored.status !== 'pending') return toView(stored)
    return toView(await this.refreshFromReceipt(stored))
  }

  private async deliver(transfer: Transfer, rpc: RpcOperation): Promise<SendResult> {
    let answer: JsonRpcResponse
    try {
      answer = await this.bundler.request('eth_sendUserOperation', [rpc, ENTRY_POINT_ADDRESS])
    } catch (error) {
      if (!(error instanceof BundlerUnreachableError)) throw error
      // We do not know whether the bundler took it. It stays pending, and is not sent again.
      return { httpStatus: 202, body: toView(transfer) }
    }

    if ('error' in answer) {
      // The bundler refused it, so it is not in its pool. The wallet is free for a new transfer.
      const failed = await markFailed(this.db, transfer.hash, answer.error.message)
      return { httpStatus: 422, body: toView(failed ?? (await this.reread(transfer))) }
    }

    return { httpStatus: 202, body: toView(transfer) }
  }

  private async refreshFromReceipt(stored: Transfer): Promise<Transfer> {
    let answer: JsonRpcResponse
    try {
      answer = await this.bundler.request('eth_getUserOperationReceipt', [stored.hash])
    } catch {
      // The bundler is down or refused the question. The stored status is still the truth we have.
      return stored
    }

    if (!('result' in answer) || answer.result === null) return stored
    const receipt = receiptSchema.safeParse(answer.result)
    if (!receipt.success) return stored
    const transactionHash = receipt.data.receipt.transactionHash.toLowerCase()

    const updated = receipt.data.success
      ? await markSucceeded(this.db, stored.hash, transactionHash)
      : await markFailed(this.db, stored.hash, REVERTED_MESSAGE, transactionHash)
    return updated ?? (await this.reread(stored))
  }

  private async nonceOf(sender: Address): Promise<bigint> {
    try {
      return await this.chain.getNonce(sender)
    } catch {
      throw new ServiceUnavailableException('The chain could not be reached, try again later')
    }
  }

  private async reread(transfer: Transfer): Promise<Transfer> {
    return (await findTransfer(this.db, transfer.hash)) ?? transfer
  }
}

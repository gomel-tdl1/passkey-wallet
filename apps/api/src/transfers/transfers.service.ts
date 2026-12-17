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
  findFailedWithoutReceipt,
  findOpenTransfer,
  findTransfer,
  insertPendingTransfer,
  insertRefusedTransfer,
  markFailed,
  markLateReverted,
  markLateSucceeded,
  markSucceeded,
} from '../db/transfers.ts'
import { findWalletByAddress } from '../db/wallets.ts'
import type { RpcOperation } from './transfers.schemas.ts'

export const OPEN_TRANSFER_MESSAGE = 'This wallet already has a transfer in progress'
const NONCE_MESSAGE = 'The nonce is not current'
const PLAIN_TRANSFER_MESSAGE = 'Only a plain ETH transfer built by this app is accepted'
const SIGNATURE_MESSAGE = 'The passkey signature is not valid'
const REVERTED_MESSAGE = 'The transfer was executed but reverted'
const EARLIER_WENT_THROUGH_MESSAGE =
  'An earlier transfer from this wallet went through; check its status before sending again'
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
  userOpHash: z.string(),
  success: z.boolean(),
  receipt: z.object({ transactionHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }),
})

type Receipt = { success: boolean; transactionHash: string }

function toReceipt(data: z.infer<typeof receiptSchema>): Receipt {
  return { success: data.success, transactionHash: data.receipt.transactionHash.toLowerCase() }
}

// The bundler's error codes for a refusal by ERC-4337 validation: it checked the operation and
// did not take it. Every other error code may mean the operation is in its pool, so it is pending.
function isValidationRefusal(code: number): boolean {
  return (code >= -32508 && code <= -32500) || code === -32521 || code === -32602
}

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

    await this.checkEarlierRefusals(wallet.address, operation.nonce, hash, rpc)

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
    if (stored.status === 'succeeded') return toView(stored)
    if (stored.status === 'failed' && stored.transactionHash) return toView(stored)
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
      // Any other error code may mean the bundler took the operation, so it stays pending.
      if (!isValidationRefusal(answer.error.code))
        return { httpStatus: 202, body: toView(transfer) }
      // A validation refusal means the bundler did not take it. The wallet is free again.
      const failed = await markFailed(this.db, transfer.hash, answer.error.message)
      return { httpStatus: 422, body: toView(failed ?? (await this.reread(this.db, transfer))) }
    }

    return { httpStatus: 202, body: toView(transfer) }
  }

  // Asks the bundler for the receipt of one operation. Undefined when there is none, when the
  // answer is malformed, or when the receipt is for another operation. Throws when the bundler
  // cannot be reached.
  private async receiptOf(hash: string): Promise<Receipt | undefined> {
    const answer = await this.bundler.request('eth_getUserOperationReceipt', [hash])
    if (!('result' in answer) || answer.result === null) return undefined
    const parsed = receiptSchema.safeParse(answer.result)
    if (!parsed.success) return undefined
    if (parsed.data.userOpHash.toLowerCase() !== hash) return undefined
    return toReceipt(parsed.data)
  }

  // Records a receipt on a pending transfer, or on a failed one that has no receipt yet. Any other
  // row is returned as it is.
  private async recordReceipt(
    executor: Database,
    stored: Transfer,
    receipt: Receipt,
  ): Promise<Transfer> {
    const { success, transactionHash } = receipt
    let updated: Transfer | undefined
    if (stored.status === 'pending') {
      updated = success
        ? await markSucceeded(executor, stored.hash, transactionHash)
        : await markFailed(executor, stored.hash, REVERTED_MESSAGE, transactionHash)
    } else if (stored.status === 'failed' && !stored.transactionHash) {
      updated = success
        ? await markLateSucceeded(executor, stored.hash, transactionHash)
        : await markLateReverted(executor, stored.hash, transactionHash, REVERTED_MESSAGE)
    } else {
      return stored
    }
    return updated ?? (await this.reread(executor, stored))
  }

  // Reads what really happened for a pending transfer, or a failed one with no receipt yet. Anything
  // the bundler does not confirm leaves the stored row as it is.
  private async refreshFromReceipt(stored: Transfer): Promise<Transfer> {
    let receipt: Receipt | undefined
    try {
      receipt = await this.receiptOf(stored.hash)
    } catch {
      // The bundler is down or refused the question. The stored status is still the truth we have.
      return stored
    }
    return receipt ? this.recordReceipt(this.db, stored, receipt) : stored
  }

  // A refused transfer may still be in the bundler's pool. Before a new transfer is saved, each
  // failed transfer of this wallet with no receipt, and a nonce below the new one, is checked. The
  // answer must be clear: no receipt, or a receipt for that exact operation. If one has a receipt,
  // it went through: the new transfer is stored as refused, so it can never be sent, and it is
  // refused. Any other answer means we cannot tell, so the new transfer waits (503).
  private async checkEarlierRefusals(
    sender: string,
    nonce: bigint,
    hash: string,
    rpc: RpcOperation,
  ): Promise<void> {
    const earlier = (await findFailedWithoutReceipt(this.db, sender)).filter(
      (transfer) => BigInt(transfer.nonce) < nonce,
    )
    for (const transfer of earlier) {
      const receipt = await this.clearReceiptOf(transfer.hash)
      if (!receipt) continue
      // The receipt and the refused transfer are saved together, or not at all. A failed save must
      // leave the earlier transfer unchanged, so that a retry is refused the same way.
      try {
        await this.db.transaction(async (tx) => {
          await this.recordReceipt(tx, transfer, receipt)
          await insertRefusedTransfer(tx, {
            hash,
            sender,
            nonce,
            operation: rpc,
            reason: EARLIER_WENT_THROUGH_MESSAGE,
          })
        })
      } catch (error) {
        // A copy of this request saved the refusal first. It also recorded the same receipt.
        if (!isUniqueViolation(error)) throw error
      }
      throw new ConflictException(EARLIER_WENT_THROUGH_MESSAGE)
    }
  }

  // Asks for a receipt and accepts only two answers: no receipt, or a receipt for this operation.
  // Any other answer, or no answer, gives 503 and changes nothing.
  private async clearReceiptOf(hash: string): Promise<Receipt | undefined> {
    const unclear = () =>
      new ServiceUnavailableException('The bundler did not answer clearly, try again later')
    let answer: JsonRpcResponse
    try {
      answer = await this.bundler.request('eth_getUserOperationReceipt', [hash])
    } catch {
      throw unclear()
    }
    if ('error' in answer) throw unclear()
    if (answer.result === null) return undefined
    const parsed = receiptSchema.safeParse(answer.result)
    if (!parsed.success || parsed.data.userOpHash.toLowerCase() !== hash) throw unclear()
    return toReceipt(parsed.data)
  }

  private async nonceOf(sender: Address): Promise<bigint> {
    try {
      return await this.chain.getNonce(sender)
    } catch {
      throw new ServiceUnavailableException('The chain could not be reached, try again later')
    }
  }

  private async reread(executor: Database, transfer: Transfer): Promise<Transfer> {
    return (await findTransfer(executor, transfer.hash)) ?? transfer
  }
}

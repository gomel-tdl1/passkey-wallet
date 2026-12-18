import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import {
  ENTRY_POINT_ADDRESS,
  getOperationHash,
  verifyOperationSignature,
} from '@passkey-wallet/shared'
import type { UserOperation } from 'viem/account-abstraction'
import {
  BundlerService,
  BundlerUnreachableError,
  type JsonRpcResponse,
} from '../bundler/bundler.service.ts'
import { isValidationRefusal } from '../bundler/json-rpc.ts'
import { ChainService, readChain } from '../chain/chain.service.ts'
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
  type PendingTransferInput,
} from '../db/transfers.ts'
import { findWalletByAddress } from '../db/wallets.ts'
import { isPlainTransfer, publicKeyOf, toOperation } from './operation.ts'
import { type Receipt, type ReceiptAnswer, toReceiptAnswer, UNCLEAR_RECEIPT } from './receipts.ts'
import { type TransferView, toView } from './transfer-view.ts'
import type { RpcOperation } from './transfers.schemas.ts'

const UNKNOWN_WALLET_MESSAGE = 'No wallet has this address'
const UNKNOWN_TRANSFER_MESSAGE = 'No transfer has this hash'
const OPEN_TRANSFER_MESSAGE = 'This wallet already has a transfer in progress'
const NONCE_MESSAGE = 'The nonce is not current'
const PLAIN_TRANSFER_MESSAGE = 'Only a plain ETH transfer built by this app is accepted'
const SIGNATURE_MESSAGE = 'The passkey signature is not valid'
const REVERTED_MESSAGE = 'The transfer was executed but reverted'
const UNCLEAR_RECEIPT_MESSAGE = 'The bundler did not answer clearly, try again later'
const EARLIER_WENT_THROUGH_MESSAGE =
  'An earlier transfer from this wallet went through; check its status before sending again'

// How a POST /transfers ended. The controller turns it into the HTTP status.
// - pending: saved and handed to the bundler, or we cannot tell whether the bundler took it.
// - known: this signed operation was saved before. Nothing is sent again.
// - refused: the bundler's validation refused it. Nothing was sent, and the wallet is free again.
export type SendOutcome = 'pending' | 'known' | 'refused'
export type SendResult = { outcome: SendOutcome; transfer: TransferView }

function result(outcome: SendOutcome, transfer: Transfer): SendResult {
  return { outcome, transfer: toView(transfer) }
}

// A failed transfer with no transaction hash: the bundler refused it, but it may still have gone
// through. Its receipt is still looked for.
function isFailedWithoutReceipt(transfer: Transfer): boolean {
  return transfer.status === 'failed' && !transfer.transactionHash
}

// A status that a receipt can no longer change.
function isFinal(transfer: Transfer): boolean {
  return (
    transfer.status === 'succeeded' ||
    (transfer.status === 'failed' && !isFailedWithoutReceipt(transfer))
  )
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
    if (existing) return result('known', existing)

    const wallet = await this.checkSendable(operation)
    const input = { hash, sender: wallet.address, nonce: operation.nonce, operation: rpc }
    await this.checkEarlierRefusals(input)

    const saved = await this.savePending(input)
    if (saved.byEarlierCopy) return result('known', saved.transfer)
    return this.deliver(saved.transfer, rpc)
  }

  // Reads what really happened from the bundler's receipt. Anything the bundler does not confirm
  // leaves the stored status as it is.
  async find(hash: string): Promise<TransferView> {
    const stored = await findTransfer(this.db, hash.toLowerCase())
    if (!stored) throw new NotFoundException(UNKNOWN_TRANSFER_MESSAGE)
    if (isFinal(stored)) return toView(stored)
    return toView(await this.refreshFromReceipt(stored))
  }

  // The API checks of section 6 of the system design, in this order: a known wallet, a plain
  // transfer, a valid signature, no open transfer, the current nonce. Each failure throws the HTTP
  // error that the page sees.
  private async checkSendable(operation: UserOperation<'0.9'>): Promise<Wallet> {
    const wallet = await findWalletByAddress(this.db, operation.sender)
    if (!wallet) throw new NotFoundException(UNKNOWN_WALLET_MESSAGE)

    if (!isPlainTransfer(operation, wallet)) throw new BadRequestException(PLAIN_TRANSFER_MESSAGE)

    if (!verifyOperationSignature(operation, publicKeyOf(wallet))) {
      throw new BadRequestException(SIGNATURE_MESSAGE)
    }

    if (await findOpenTransfer(this.db, wallet.address)) {
      throw new ConflictException(OPEN_TRANSFER_MESSAGE)
    }

    const nonce = await readChain(() => this.chain.getNonce(operation.sender))
    if (nonce !== operation.nonce) throw new ConflictException(NONCE_MESSAGE)

    return wallet
  }

  // Saves the transfer as pending. If another request raced past the checks and saved first, the
  // same operation gets what is stored, and a different one loses to the open transfer.
  private async savePending(
    input: PendingTransferInput,
  ): Promise<{ transfer: Transfer; byEarlierCopy: boolean }> {
    try {
      return { transfer: await insertPendingTransfer(this.db, input), byEarlierCopy: false }
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const stored = await findTransfer(this.db, input.hash)
      if (stored) return { transfer: stored, byEarlierCopy: true }
      throw new ConflictException(OPEN_TRANSFER_MESSAGE)
    }
  }

  private async deliver(transfer: Transfer, rpc: RpcOperation): Promise<SendResult> {
    let answer: JsonRpcResponse
    try {
      answer = await this.bundler.request('eth_sendUserOperation', [rpc, ENTRY_POINT_ADDRESS])
    } catch (error) {
      if (!(error instanceof BundlerUnreachableError)) throw error
      // We do not know whether the bundler took it. It stays pending, and is not sent again.
      return result('pending', transfer)
    }

    // Any answer but a validation refusal may mean the bundler took the operation: it stays pending.
    if (!('error' in answer) || !isValidationRefusal(answer.error.code)) {
      return result('pending', transfer)
    }

    // A validation refusal means the bundler did not take it. The wallet is free again.
    const failed = await markFailed(this.db, transfer.hash, answer.error.message)
    return result('refused', failed ?? (await this.reread(this.db, transfer)))
  }

  // Asks the bundler for the receipt of one operation. Never throws: no answer is "unclear".
  private async askForReceipt(hash: string): Promise<ReceiptAnswer> {
    try {
      const answer = await this.bundler.request('eth_getUserOperationReceipt', [hash])
      return toReceiptAnswer(answer, hash)
    } catch {
      return UNCLEAR_RECEIPT
    }
  }

  // Reads what really happened for a pending transfer, or a failed one with no receipt yet. Anything
  // the bundler does not confirm leaves the stored row as it is.
  private async refreshFromReceipt(stored: Transfer): Promise<Transfer> {
    const answer = await this.askForReceipt(stored.hash)
    return answer.kind === 'receipt' ? this.recordReceipt(this.db, stored, answer.receipt) : stored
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
    } else if (isFailedWithoutReceipt(stored)) {
      updated = success
        ? await markLateSucceeded(executor, stored.hash, transactionHash)
        : await markLateReverted(executor, stored.hash, transactionHash, REVERTED_MESSAGE)
    } else {
      return stored
    }
    return updated ?? (await this.reread(executor, stored))
  }

  // A refused transfer may still be in the bundler's pool. Before a new transfer is saved, each
  // failed transfer of this wallet with no receipt, and a nonce below the new one, is checked. The
  // answer must be clear: no receipt, or a receipt for that exact operation. If one has a receipt,
  // it went through: the new transfer is stored as refused, so it can never be sent, and it is
  // refused. Any other answer means we cannot tell, so the new transfer waits (503).
  private async checkEarlierRefusals(input: PendingTransferInput): Promise<void> {
    const earlier = (await findFailedWithoutReceipt(this.db, input.sender)).filter(
      (transfer) => BigInt(transfer.nonce) < input.nonce,
    )
    for (const transfer of earlier) {
      const receipt = await this.clearReceiptOf(transfer.hash)
      if (!receipt) continue
      await this.storeRefusal(transfer, receipt, input)
      throw new ConflictException(EARLIER_WENT_THROUGH_MESSAGE)
    }
  }

  // Accepts only two answers: no receipt, or a receipt for this operation. Any other answer, or no
  // answer, gives 503 and changes nothing.
  private async clearReceiptOf(hash: string): Promise<Receipt | undefined> {
    const answer = await this.askForReceipt(hash)
    if (answer.kind === 'unclear') throw new ServiceUnavailableException(UNCLEAR_RECEIPT_MESSAGE)
    return answer.kind === 'receipt' ? answer.receipt : undefined
  }

  // The receipt of the earlier transfer and the refused new transfer are saved together, or not at
  // all. A failed save must leave the earlier transfer unchanged, so that a retry is refused the
  // same way.
  private async storeRefusal(
    earlier: Transfer,
    receipt: Receipt,
    input: PendingTransferInput,
  ): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        await this.recordReceipt(tx, earlier, receipt)
        await insertRefusedTransfer(tx, { ...input, reason: EARLIER_WENT_THROUGH_MESSAGE })
      })
    } catch (error) {
      // A copy of this request saved the refusal first. It also recorded the same receipt.
      if (!isUniqueViolation(error)) throw error
    }
  }

  private async reread(executor: Database, transfer: Transfer): Promise<Transfer> {
    return (await findTransfer(executor, transfer.hash)) ?? transfer
  }
}

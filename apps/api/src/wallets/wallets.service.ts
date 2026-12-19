import { ConflictException, Inject, Injectable } from '@nestjs/common'
import { encodeInitData, type WalletRecord } from '@passkey-wallet/shared'
import type { Address, Hex } from 'viem'
import { ChainService, readChain } from '../chain/chain.service.ts'
import type { Database } from '../db/client.ts'
import { DATABASE } from '../db/database.token.ts'
import { isUniqueViolation } from '../db/errors.ts'
import type { Wallet } from '../db/schema.ts'
import { findWallet, saveWallet } from '../db/wallets.ts'
import type { CreateWalletInput } from './wallets.schemas.ts'

const ALREADY_SAVED_WITH_ANOTHER_KEY = 'This passkey ID is already saved with another key'
const ADDRESS_ALREADY_USED = 'This wallet address is already used by another passkey'

// The database's CHECK constraints guarantee the hex formats, so these strings are typed as hex.
function toRecord(wallet: Wallet): WalletRecord {
  return {
    passkeyId: wallet.passkeyId,
    publicKeyX: wallet.publicKeyX as Hex,
    publicKeyY: wallet.publicKeyY as Hex,
    address: wallet.address as Address,
  }
}

@Injectable()
export class WalletsService {
  private readonly db: Database
  private readonly chain: ChainService

  constructor(@Inject(DATABASE) db: Database, @Inject(ChainService) chain: ChainService) {
    this.db = db
    this.chain = chain
  }

  // Returns created: true for a new wallet and false for the same key sent again.
  // A saved passkey ID is never changed. A different key for it is refused.
  async create(input: CreateWalletInput): Promise<{ wallet: WalletRecord; created: boolean }> {
    const existing = await findWallet(this.db, input.passkeyId)
    if (existing) return { wallet: this.sameKeyOrRefuse(existing, input), created: false }

    const address = await this.predictAddress(input)

    try {
      const result = await saveWallet(this.db, {
        passkeyId: input.passkeyId,
        publicKeyX: input.publicKeyX,
        publicKeyY: input.publicKeyY,
        address,
      })
      if (!result.saved) {
        return { wallet: this.sameKeyOrRefuse(result.wallet, input), created: false }
      }
      return { wallet: toRecord(result.wallet), created: true }
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ADDRESS_ALREADY_USED)
      throw error
    }
  }

  async find(passkeyId: string): Promise<WalletRecord | undefined> {
    const wallet = await findWallet(this.db, passkeyId)
    return wallet && toRecord(wallet)
  }

  private sameKeyOrRefuse(wallet: Wallet, input: CreateWalletInput): WalletRecord {
    const sameKey =
      wallet.publicKeyX === input.publicKeyX.toLowerCase() &&
      wallet.publicKeyY === input.publicKeyY.toLowerCase()
    if (!sameKey) throw new ConflictException(ALREADY_SAVED_WITH_ANOTHER_KEY)
    return toRecord(wallet)
  }

  private async predictAddress(input: CreateWalletInput): Promise<Address> {
    const initData: Hex = encodeInitData(input.publicKeyX as Hex, input.publicKeyY as Hex)
    return readChain(() => this.chain.predictAddress(initData))
  }
}

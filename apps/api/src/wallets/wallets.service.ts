import { ConflictException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import { encodeInitData } from '@passkey-wallet/shared'
import type { Address, Hex } from 'viem'
import { ChainService } from '../chain/chain.service.ts'
import type { Database } from '../db/client.ts'
import { DATABASE } from '../db/database.token.ts'
import type { Wallet } from '../db/schema.ts'
import { findWallet, saveWallet } from '../db/wallets.ts'
import type { CreateWalletInput } from './wallets.schemas.ts'

export type WalletView = {
  passkeyId: string
  publicKeyX: string
  publicKeyY: string
  address: string
}

export const ALREADY_SAVED_WITH_ANOTHER_KEY = 'This passkey ID is already saved with another key'
const ADDRESS_ALREADY_USED = 'This wallet address is already used by another passkey'

// Postgres error code 23505: a unique constraint is violated. Drizzle may wrap the driver error.
function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } }
  return (e.code ?? e.cause?.code) === '23505'
}

function toView(wallet: Wallet): WalletView {
  return {
    passkeyId: wallet.passkeyId,
    publicKeyX: wallet.publicKeyX,
    publicKeyY: wallet.publicKeyY,
    address: wallet.address,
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
  async create(input: CreateWalletInput): Promise<{ wallet: WalletView; created: boolean }> {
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
      return { wallet: toView(result.wallet), created: true }
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ADDRESS_ALREADY_USED)
      throw error
    }
  }

  async find(passkeyId: string): Promise<WalletView | undefined> {
    const wallet = await findWallet(this.db, passkeyId)
    return wallet && toView(wallet)
  }

  private sameKeyOrRefuse(wallet: Wallet, input: CreateWalletInput): WalletView {
    const sameKey =
      wallet.publicKeyX === input.publicKeyX.toLowerCase() &&
      wallet.publicKeyY === input.publicKeyY.toLowerCase()
    if (!sameKey) throw new ConflictException(ALREADY_SAVED_WITH_ANOTHER_KEY)
    return toView(wallet)
  }

  private async predictAddress(input: CreateWalletInput): Promise<Address> {
    const initData: Hex = encodeInitData(input.publicKeyX as Hex, input.publicKeyY as Hex)
    try {
      return await this.chain.predictAddress(initData)
    } catch {
      throw new ServiceUnavailableException('The chain could not be reached, try again later')
    }
  }
}

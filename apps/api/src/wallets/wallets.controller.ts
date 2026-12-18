import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { StatusSetter } from '../common/http.ts'
import { perMinute, WALLET_CREATIONS_PER_MINUTE } from '../common/rate-limits.ts'
import { type CreateWalletInput, createWalletSchema, passkeyIdSchema } from './wallets.schemas.ts'
import { WalletsService } from './wallets.service.ts'

@Controller('wallets')
export class WalletsController {
  private readonly wallets: WalletsService

  constructor(@Inject(WalletsService) wallets: WalletsService) {
    this.wallets = wallets
  }

  @Post()
  @Throttle(perMinute(WALLET_CREATIONS_PER_MINUTE))
  async create(
    @Body({ schema: createWalletSchema }) body: CreateWalletInput,
    @Res({ passthrough: true }) response: StatusSetter,
  ) {
    const { wallet, created } = await this.wallets.create(body)
    // A new wallet is 201. The same key sent again is a safe retry, so it is 200.
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK)
    return wallet
  }

  @Get(':passkeyId')
  async find(@Param('passkeyId', { schema: passkeyIdSchema }) passkeyId: string) {
    const wallet = await this.wallets.find(passkeyId)
    if (!wallet) throw new NotFoundException('No wallet has this passkey ID')
    return wallet
  }
}

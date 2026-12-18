import { Body, Controller, Get, HttpStatus, Inject, Param, Post, Res } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { StatusSetter } from '../common/http.ts'
import { perMinute, TRANSFERS_PER_MINUTE } from '../common/rate-limits.ts'
import {
  type SendTransferInput,
  sendTransferSchema,
  transferHashSchema,
} from './transfers.schemas.ts'
import { type SendOutcome, TransfersService } from './transfers.service.ts'

const HTTP_STATUS_OF: Record<SendOutcome, HttpStatus> = {
  pending: HttpStatus.ACCEPTED,
  known: HttpStatus.OK,
  refused: HttpStatus.UNPROCESSABLE_ENTITY,
}

@Controller('transfers')
export class TransfersController {
  private readonly transfers: TransfersService

  constructor(@Inject(TransfersService) transfers: TransfersService) {
    this.transfers = transfers
  }

  @Post()
  @Throttle(perMinute(TRANSFERS_PER_MINUTE))
  async send(
    @Body({ schema: sendTransferSchema }) body: SendTransferInput,
    @Res({ passthrough: true }) response: StatusSetter,
  ) {
    const { outcome, transfer } = await this.transfers.send(body.operation)
    response.status(HTTP_STATUS_OF[outcome])
    return transfer
  }

  @Get(':hash')
  async find(@Param('hash', { schema: transferHashSchema }) hash: string) {
    return this.transfers.find(hash)
  }
}

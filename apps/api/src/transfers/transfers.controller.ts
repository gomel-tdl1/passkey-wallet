import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import {
  type SendTransferInput,
  sendTransferSchema,
  transferHashSchema,
} from './transfers.schemas.ts'
import { TransfersService } from './transfers.service.ts'

// The part of the Express response that the controller uses to choose the status code.
type StatusSetter = { status(code: number): unknown }

@Controller('transfers')
export class TransfersController {
  private readonly transfers: TransfersService

  constructor(@Inject(TransfersService) transfers: TransfersService) {
    this.transfers = transfers
  }

  // 202 when the bundler took it, 200 for a transfer that was already sent, 422 when it refused.
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async send(
    @Body({ schema: sendTransferSchema }) body: SendTransferInput,
    @Res({ passthrough: true }) response: StatusSetter,
  ) {
    const result = await this.transfers.send(body.operation)
    response.status(result.httpStatus)
    return result.body
  }

  @Get(':hash')
  async find(@Param('hash', { schema: transferHashSchema }) hash: string) {
    return this.transfers.find(hash)
  }
}

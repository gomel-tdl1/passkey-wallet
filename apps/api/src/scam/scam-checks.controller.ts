import { Controller, Get, Inject, Param } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { Address } from 'viem'
import { addressSchema } from '../common/hex.schemas.ts'
import { perMinute, SCAM_CHECKS_PER_MINUTE } from '../common/rate-limits.ts'
import { ScamChecksService } from './scam-checks.service.ts'

@Controller('scam-checks')
export class ScamChecksController {
  private readonly scamChecks: ScamChecksService

  constructor(@Inject(ScamChecksService) scamChecks: ScamChecksService) {
    this.scamChecks = scamChecks
  }

  @Get(':address')
  @Throttle(perMinute(SCAM_CHECKS_PER_MINUTE))
  async check(@Param('address', { schema: addressSchema }) address: string) {
    // addressSchema has already checked the format, so this is an Address.
    const outcome = await this.scamChecks.check(address as Address)
    return { address, ...outcome }
  }
}

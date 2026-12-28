import { Module, StandardSchemaValidationPipe } from '@nestjs/common'
import { APP_GUARD, APP_PIPE } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { BundlerController } from './bundler/bundler.controller.ts'
import { BundlerService, HttpBundlerService } from './bundler/bundler.service.ts'
import { ChainService, ViemChainService } from './chain/chain.service.ts'
import { CLOCK, systemClock } from './common/clock.ts'
import { DEFAULT_RATE_LIMIT } from './common/rate-limits.ts'
import { CONFIG, type Config, loadConfig } from './config.ts'
import { connectDatabase } from './db/client.ts'
import { DATABASE } from './db/database.token.ts'
import { DemoListProvider } from './scam/demo-list.ts'
import { GoPlusProvider } from './scam/goplus.ts'
import { SCAM_PROVIDERS, type ScamProvider } from './scam/provider.ts'
import { ScamChecksController } from './scam/scam-checks.controller.ts'
import { ScamChecksService } from './scam/scam-checks.service.ts'
import { TransfersController } from './transfers/transfers.controller.ts'
import { TransfersService } from './transfers/transfers.service.ts'
import { WalletsController } from './wallets/wallets.controller.ts'
import { WalletsService } from './wallets/wallets.service.ts'

@Module({
  imports: [
    // Routes with a stricter limit set it with @Throttle (see common/rate-limits.ts).
    ThrottlerModule.forRoot([DEFAULT_RATE_LIMIT]),
  ],
  controllers: [WalletsController, BundlerController, TransfersController, ScamChecksController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    {
      provide: DATABASE,
      inject: [CONFIG],
      useFactory: (config: Config) => connectDatabase(config.databaseUrl),
    },
    { provide: CLOCK, useValue: systemClock },
    {
      provide: SCAM_PROVIDERS,
      inject: [CONFIG],
      // Every provider the scam check asks. A new provider is one more line here.
      useFactory: (config: Config): ScamProvider[] => [
        new GoPlusProvider(config),
        new DemoListProvider(),
      ],
    },
    { provide: ChainService, useClass: ViemChainService },
    { provide: BundlerService, useClass: HttpBundlerService },
    WalletsService,
    TransfersService,
    ScamChecksService,
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}

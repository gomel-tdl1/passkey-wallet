import { Module, StandardSchemaValidationPipe } from '@nestjs/common'
import { APP_GUARD, APP_PIPE } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { BundlerController } from './bundler/bundler.controller.ts'
import { BundlerService, HttpBundlerService } from './bundler/bundler.service.ts'
import { ChainService, ViemChainService } from './chain/chain.service.ts'
import { DEFAULT_RATE_LIMIT } from './common/rate-limits.ts'
import { CONFIG, type Config, loadConfig } from './config.ts'
import { connectDatabase } from './db/client.ts'
import { DATABASE } from './db/database.token.ts'
import { TransfersController } from './transfers/transfers.controller.ts'
import { TransfersService } from './transfers/transfers.service.ts'
import { WalletsController } from './wallets/wallets.controller.ts'
import { WalletsService } from './wallets/wallets.service.ts'

@Module({
  imports: [
    // Routes with a stricter limit set it with @Throttle (see common/rate-limits.ts).
    ThrottlerModule.forRoot([DEFAULT_RATE_LIMIT]),
  ],
  controllers: [WalletsController, BundlerController, TransfersController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    {
      provide: DATABASE,
      inject: [CONFIG],
      useFactory: (config: Config) => connectDatabase(config.databaseUrl),
    },
    { provide: ChainService, useClass: ViemChainService },
    { provide: BundlerService, useClass: HttpBundlerService },
    WalletsService,
    TransfersService,
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}

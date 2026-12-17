import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { APP_OPTIONS, configureApp } from '../../src/app.factory.ts'
import { AppModule } from '../../src/app.module.ts'
import { BundlerService } from '../../src/bundler/bundler.service.ts'
import { ChainService } from '../../src/chain/chain.service.ts'
import { CONFIG, type Config } from '../../src/config.ts'
import { DATABASE } from '../../src/db/database.token.ts'
import { createTestDatabase } from './database.ts'

export const testConfig: Config = {
  databaseUrl: 'postgres://fake',
  sepoliaRpcUrl: 'https://rpc.example.invalid/fake',
  bundlerUrl: 'https://bundler.example.invalid/rpc',
  apiPort: 3001,
}

const apps: NestExpressApplication[] = []

// A fresh app with its own database and rate limits. Only the chain and the bundler are replaced.
export async function startApp(options: { chain: ChainService; bundler: BundlerService }) {
  const db = await createTestDatabase()
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(testConfig)
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ChainService)
    .useValue(options.chain)
    .overrideProvider(BundlerService)
    .useValue(options.bundler)
    .compile()

  const app = moduleRef.createNestApplication<NestExpressApplication>(APP_OPTIONS)
  configureApp(app)
  await app.init()
  apps.push(app)
  return { server: app.getHttpServer(), db }
}

// Call from afterEach so every app is closed after its test.
export async function closeApps(): Promise<void> {
  for (const app of apps.splice(0)) await app.close()
}

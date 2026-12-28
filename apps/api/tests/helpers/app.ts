import type { Server } from 'node:http'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { APP_OPTIONS, configureApp } from '../../src/app.factory.ts'
import { AppModule } from '../../src/app.module.ts'
import { BundlerService } from '../../src/bundler/bundler.service.ts'
import { ChainService } from '../../src/chain/chain.service.ts'
import { CLOCK, type Clock } from '../../src/common/clock.ts'
import { CONFIG } from '../../src/config.ts'
import { DATABASE } from '../../src/db/database.token.ts'
import { SCAM_PROVIDERS, type ScamProvider } from '../../src/scam/provider.ts'
import { testConfig } from './config.ts'
import { createTestDatabase } from './database.ts'
import { FakeBundler, FakeClock } from './fakes.ts'

const apps: NestExpressApplication[] = []

// A fresh app with its own database and rate limits. The chain, the bundler, the scam providers
// and the clock are replaced, so no test reaches the real GoPlus.
export async function startApp(options: {
  chain: ChainService
  bundler?: BundlerService
  scamProviders?: ScamProvider[]
  clock?: Clock
}) {
  const db = await createTestDatabase()
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(testConfig)
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ChainService)
    .useValue(options.chain)
    .overrideProvider(BundlerService)
    .useValue(options.bundler ?? new FakeBundler())
    .overrideProvider(SCAM_PROVIDERS)
    .useValue(options.scamProviders ?? [])
    .overrideProvider(CLOCK)
    .useValue(options.clock ?? new FakeClock())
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

// POST /wallets with this body, as the page sends it.
export function postWallet(server: Server, body: object) {
  return request(server).post('/wallets').send(body)
}

// POST /wallets for a passkey ID and a public key.
export function createWallet(server: Server, passkeyId: string, key: { x: string; y: string }) {
  return postWallet(server, { passkeyId, publicKeyX: key.x, publicKeyY: key.y })
}

export function getWallet(server: Server, passkeyId: string) {
  return request(server).get(`/wallets/${passkeyId}`)
}

// GET /scam-checks/:address, as the page asks it.
export function getScamCheck(server: Server, address: string) {
  return request(server).get(`/scam-checks/${address}`)
}

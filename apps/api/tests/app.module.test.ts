import { Test } from '@nestjs/testing'
import { describe, expect, it } from 'vitest'
import { AppModule } from '../src/app.module.ts'
import { CONFIG } from '../src/config.ts'
import { DATABASE } from '../src/db/database.token.ts'
import { SCAM_PROVIDERS, type ScamProvider } from '../src/scam/provider.ts'
import { testConfig } from './helpers/config.ts'
import { createTestDatabase } from './helpers/database.ts'

describe('AppModule', () => {
  it('asks GoPlus and the demo list, in that order, for every scam check', async () => {
    const db = await createTestDatabase()
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CONFIG)
      .useValue(testConfig)
      .overrideProvider(DATABASE)
      .useValue(db)
      .compile()

    try {
      const providers = moduleRef.get<ScamProvider[]>(SCAM_PROVIDERS)

      expect(providers.map((provider) => provider.name)).toEqual(['GoPlus', 'Demo list'])
    } finally {
      await moduleRef.close()
    }
  })
})

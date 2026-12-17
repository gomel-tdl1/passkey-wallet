import type { NestExpressApplication } from '@nestjs/platform-express'

// Settings shared by main.ts and the tests, so the tests check the real setup.
export function configureApp(app: NestExpressApplication): void {
  // Nest's default JSON limit is 100 kB. Wallet requests are a few hundred bytes.
  app.useBodyParser('json', { limit: '10kb' })
}

import type { NestApplicationOptions } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'

// Nest's built-in body parsers are off. Only the JSON parser in configureApp runs, so a form
// post is not parsed. Used by main.ts and the tests, so the tests check the real setup.
export const APP_OPTIONS: NestApplicationOptions = { bodyParser: false }

export function configureApp(app: NestExpressApplication): void {
  // Wallet requests are a few hundred bytes. 10 kB is far more than they need.
  app.useBodyParser('json', { limit: '10kb' })
}

import type { NestApplicationOptions } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'

// Nest's built-in body parsers are off. Only the JSON parser in configureApp runs, so a form
// post is not parsed. Used by main.ts and the tests, so the tests check the real setup.
export const APP_OPTIONS: NestApplicationOptions = { bodyParser: false }

// Wallet requests are a few hundred bytes. 10 kB is far more than they need.
const JSON_BODY_LIMIT = '10kb'

export function configureApp(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT })
}

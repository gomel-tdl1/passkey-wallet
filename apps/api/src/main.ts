import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { APP_OPTIONS, configureApp } from './app.factory.ts'
import { AppModule } from './app.module.ts'
import { loadConfig } from './config.ts'

// Only this computer can reach the API. The public server is a later spec.
const app = await NestFactory.create<NestExpressApplication>(AppModule, APP_OPTIONS)
configureApp(app)
await app.listen(loadConfig().apiPort, '127.0.0.1')

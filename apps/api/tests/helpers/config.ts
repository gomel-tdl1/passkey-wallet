import type { Config } from '../../src/config.ts'

// Settings for tests. None of these addresses is ever reached.
export const testConfig: Config = {
  databaseUrl: 'postgres://fake',
  sepoliaRpcUrl: 'https://rpc.example.invalid/fake',
  bundlerUrl: 'https://bundler.example.invalid/rpc',
  goplusUrl: 'https://goplus.example.invalid',
  apiPort: 3001,
}

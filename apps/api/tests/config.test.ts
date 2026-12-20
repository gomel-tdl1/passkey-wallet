import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'

const databaseUrl = 'postgres://passkey:fake-password@127.0.0.1:5432/passkey_wallet'
const rpcUrl = 'https://rpc.example.invalid/secret-key-123'
const bundlerUrl = 'https://bundler.example.invalid/rpc'
const goplusUrl = 'https://goplus.example.invalid'

describe('loadConfig', () => {
  it('names the missing DATABASE_URL and does not print the other values', () => {
    let message = ''
    try {
      loadConfig({ SEPOLIA_RPC_URL: rpcUrl })
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).toContain('DATABASE_URL')
    expect(message).not.toContain(rpcUrl)
    expect(message).not.toContain('secret-key-123')
  })

  it('gives API_PORT 3001 when it is not set', () => {
    const config = loadConfig({
      DATABASE_URL: databaseUrl,
      SEPOLIA_RPC_URL: rpcUrl,
      BUNDLER_URL: bundlerUrl,
      GOPLUS_URL: goplusUrl,
    })

    expect(config.apiPort).toBe(3001)
    expect(config.databaseUrl).toBe(databaseUrl)
    expect(config.sepoliaRpcUrl).toBe(rpcUrl)
  })

  it('reads API_PORT as a number', () => {
    const config = loadConfig({
      DATABASE_URL: databaseUrl,
      SEPOLIA_RPC_URL: rpcUrl,
      BUNDLER_URL: bundlerUrl,
      GOPLUS_URL: goplusUrl,
      API_PORT: '4010',
    })

    expect(config.apiPort).toBe(4010)
  })

  it('names a missing BUNDLER_URL and does not print its value', () => {
    let message = ''
    try {
      loadConfig({ DATABASE_URL: databaseUrl, SEPOLIA_RPC_URL: rpcUrl })
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).toContain('BUNDLER_URL')
  })

  it('reads BUNDLER_URL as the bundler address', () => {
    const config = loadConfig({
      DATABASE_URL: databaseUrl,
      SEPOLIA_RPC_URL: rpcUrl,
      BUNDLER_URL: bundlerUrl,
      GOPLUS_URL: goplusUrl,
    })

    expect(config.bundlerUrl).toBe(bundlerUrl)
  })

  it('names a missing GOPLUS_URL', () => {
    let message = ''
    try {
      loadConfig({ DATABASE_URL: databaseUrl, SEPOLIA_RPC_URL: rpcUrl, BUNDLER_URL: bundlerUrl })
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).toContain('GOPLUS_URL')
  })

  it('reads GOPLUS_URL as the GoPlus address', () => {
    const config = loadConfig({
      DATABASE_URL: databaseUrl,
      SEPOLIA_RPC_URL: rpcUrl,
      BUNDLER_URL: bundlerUrl,
      GOPLUS_URL: goplusUrl,
    })

    expect(config.goplusUrl).toBe(goplusUrl)
  })
})

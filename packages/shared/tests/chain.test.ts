import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CHAIN_ID,
  chain,
  ENTRY_POINT_ADDRESS,
  FACTORY_ADDRESS,
  IMPLEMENTATION_ADDRESS,
} from '../src/chain.ts'

const deployed = JSON.parse(
  readFileSync(
    new URL(
      '../../contracts/ignition/deployments/chain-11155111/deployed_addresses.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as Record<string, string>

describe('chain', () => {
  it('is Sepolia', () => {
    expect(CHAIN_ID).toBe(11155111)
    expect(chain.id).toBe(11155111)
  })

  it('uses EntryPoint v0.9', () => {
    expect(ENTRY_POINT_ADDRESS).toBe('0x433709009B8330FDa32311DF1C2AFA402eD8D009')
  })

  it('reads the factory and implementation from the deployment folder', () => {
    expect(FACTORY_ADDRESS).toBe(deployed['PasskeyWalletModule#AccountFactory'])
    expect(IMPLEMENTATION_ADDRESS).toBe(deployed['PasskeyWalletModule#PasskeyWallet'])
  })
})

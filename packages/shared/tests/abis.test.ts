import { readFileSync } from 'node:fs'
import { type Abi, type AbiFunction, toFunctionSignature } from 'viem'
import { describe, expect, it } from 'vitest'
import { accountFactoryAbi, passkeyWalletAbi } from '../src/abis.ts'

const artifactsFolder = new URL(
  '../../contracts/ignition/deployments/chain-11155111/artifacts/',
  import.meta.url,
)

function compiledAbi(artifactName: string): Abi {
  const artifact = JSON.parse(
    readFileSync(new URL(`${encodeURIComponent(artifactName)}.json`, artifactsFolder), 'utf8'),
  )
  return artifact.abi as Abi
}

function functionsOf(abi: Abi): AbiFunction[] {
  return abi.filter((item): item is AbiFunction => item.type === 'function')
}

// Every function we hand-write must exist in the compiled contract with the same stateMutability.
function expectMatchesCompiled(ours: Abi, artifactName: string) {
  const compiled = functionsOf(compiledAbi(artifactName))
  for (const fn of functionsOf(ours)) {
    const signature = toFunctionSignature(fn)
    const match = compiled.find((candidate) => toFunctionSignature(candidate) === signature)
    expect(match, `${signature} exists in ${artifactName}`).toBeDefined()
    expect(fn.stateMutability, `${signature} stateMutability`).toBe(match?.stateMutability)
    expect(
      fn.outputs.map((output) => output.type),
      `${signature} output types`,
    ).toEqual(match?.outputs.map((output) => output.type))
  }
}

describe('abis', () => {
  it('accountFactoryAbi matches the compiled AccountFactory', () => {
    expectMatchesCompiled(accountFactoryAbi, 'PasskeyWalletModule#AccountFactory')
  })

  it('passkeyWalletAbi matches the compiled PasskeyWallet', () => {
    expectMatchesCompiled(passkeyWalletAbi, 'PasskeyWalletModule#PasskeyWallet')
  })
})

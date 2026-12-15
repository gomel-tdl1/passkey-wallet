import assert from 'node:assert/strict'
import { test } from 'node:test'
import { network } from 'hardhat'
import { encodeFunctionData } from 'viem'
import PasskeyWalletModule from '../ignition/modules/PasskeyWallet.ts'
import { createPasskey } from './helpers/passkey.ts'

test('the module deploys a working factory', async () => {
  const { ignition, viem } = await network.create('local')
  const publicClient = await viem.getPublicClient()
  const { implementation, factory } = await ignition.deploy(PasskeyWalletModule)

  // AccountFactory has no implementation() getter. Its clones embed the implementation's
  // address in their bytecode (EIP-1167), so check that the first wallet points at it.
  const passkey = createPasskey()
  const initData = encodeFunctionData({
    abi: implementation.abi,
    functionName: 'initializeWebAuthn',
    args: [passkey.x, passkey.y],
  })
  const address = await factory.read.predictAddress([initData])

  const hash = await factory.write.cloneAndInitialize([initData])
  await publicClient.waitForTransactionReceipt({ hash })

  const code = await publicClient.getCode({ address })
  assert.ok(code)
  assert.ok(code.toLowerCase().includes(implementation.address.slice(2).toLowerCase()))

  const wallet = await viem.getContractAt('PasskeyWallet', address)
  const [qx, qy] = await wallet.read.signer()
  assert.equal(qx, passkey.x)
  assert.equal(qy, passkey.y)

  // The deployed implementation must be locked, so nobody can initialize it.
  const other = createPasskey()
  await viem.assertions.revertWithCustomError(
    implementation.write.initializeWebAuthn([other.x, other.y]),
    implementation,
    'InvalidInitialization',
  )
})

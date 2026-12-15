import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeFunctionData, parseEther } from 'viem'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { createPasskey, type Passkey } from './helpers/passkey.ts'
import {
  buildOperation,
  type Call,
  type Context,
  createWallet,
  encodeExecute,
  expectFailedOp,
  setup,
  signOperation,
  submit,
  type Wallet,
} from './helpers/setup.ts'

// A fresh address with no balance. The key is random and created in memory only.
function freshAddress() {
  return privateKeyToAddress(generatePrivateKey())
}

// Signs one operation with nonce 0 that makes the wallet call the given calls.
function signedCalls(context: Context, passkey: Passkey, wallet: Wallet, calls: Call[]) {
  return signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData: encodeExecute(calls) }),
  )
}

async function deployedWallet(context: Context, passkey: Passkey): Promise<Wallet> {
  return createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
}

test('receives ERC-20 tokens', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const token = await context.viem.deployContract('TestERC20')
  const bundler = context.bundler.account.address

  await token.write.mint([bundler, 100n])
  await token.write.transfer([wallet.address, 100n])

  assert.equal(await token.read.balanceOf([wallet.address]), 100n)
})

test('sends ERC-20 tokens', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const token = await context.viem.deployContract('TestERC20')
  const recipient = freshAddress()
  await token.write.mint([wallet.address, 100n])

  const operation = signedCalls(context, passkey, wallet, [
    {
      to: token.address,
      value: 0n,
      data: encodeFunctionData({
        abi: token.abi,
        functionName: 'transfer',
        args: [recipient, 40n],
      }),
    },
  ])

  assert.equal((await submit(context, operation)).success, true)
  assert.equal(await token.read.balanceOf([recipient]), 40n)
  assert.equal(await token.read.balanceOf([wallet.address]), 60n)
})

test('receives an ERC-721 NFT through safeTransferFrom', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const nft = await context.viem.deployContract('TestERC721')
  const bundler = context.bundler.account.address

  await nft.write.mint([bundler, 1n])
  await nft.write.safeTransferFrom([bundler, wallet.address, 1n])

  assert.equal((await nft.read.ownerOf([1n])).toLowerCase(), wallet.address.toLowerCase())
})

test('sends an ERC-721 NFT', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const nft = await context.viem.deployContract('TestERC721')
  const recipient = freshAddress()
  await nft.write.mint([wallet.address, 1n])

  const operation = signedCalls(context, passkey, wallet, [
    {
      to: nft.address,
      value: 0n,
      data: encodeFunctionData({
        abi: nft.abi,
        functionName: 'safeTransferFrom',
        args: [wallet.address, recipient, 1n],
      }),
    },
  ])

  assert.equal((await submit(context, operation)).success, true)
  assert.equal((await nft.read.ownerOf([1n])).toLowerCase(), recipient.toLowerCase())
})

test('receives ERC-1155 tokens, one type and a batch', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const token = await context.viem.deployContract('TestERC1155')
  const bundler = context.bundler.account.address

  await token.write.mint([bundler, 1n, 10n])
  await token.write.mint([bundler, 2n, 10n])
  await token.write.mint([bundler, 3n, 10n])
  await token.write.safeTransferFrom([bundler, wallet.address, 1n, 4n, '0x'])
  await token.write.safeBatchTransferFrom([bundler, wallet.address, [2n, 3n], [5n, 6n], '0x'])

  assert.equal(await token.read.balanceOf([wallet.address, 1n]), 4n)
  assert.equal(await token.read.balanceOf([wallet.address, 2n]), 5n)
  assert.equal(await token.read.balanceOf([wallet.address, 3n]), 6n)
})

test('sends ERC-1155 tokens', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await deployedWallet(context, passkey)
  const token = await context.viem.deployContract('TestERC1155')
  const recipient = freshAddress()
  await token.write.mint([wallet.address, 1n, 10n])

  const operation = signedCalls(context, passkey, wallet, [
    {
      to: token.address,
      value: 0n,
      data: encodeFunctionData({
        abi: token.abi,
        functionName: 'safeTransferFrom',
        args: [wallet.address, recipient, 1n, 3n, '0x'],
      }),
    },
  ])

  assert.equal((await submit(context, operation)).success, true)
  assert.equal(await token.read.balanceOf([recipient, 1n]), 3n)
  assert.equal(await token.read.balanceOf([wallet.address, 1n]), 7n)
})

test('rejects tokens sent with another passkey', async () => {
  const context = await setup()
  const owner = createPasskey()
  const wallet = await deployedWallet(context, owner)
  const erc20 = await context.viem.deployContract('TestERC20')
  const nft = await context.viem.deployContract('TestERC721')
  const erc1155 = await context.viem.deployContract('TestERC1155')
  const recipient = freshAddress()
  await erc20.write.mint([wallet.address, 100n])
  await nft.write.mint([wallet.address, 1n])
  await erc1155.write.mint([wallet.address, 1n, 10n])

  // One batch that moves all three kinds of token, signed by a passkey that is not the owner.
  const operation = signedCalls(context, createPasskey(), wallet, [
    {
      to: erc20.address,
      value: 0n,
      data: encodeFunctionData({
        abi: erc20.abi,
        functionName: 'transfer',
        args: [recipient, 100n],
      }),
    },
    {
      to: nft.address,
      value: 0n,
      data: encodeFunctionData({
        abi: nft.abi,
        functionName: 'safeTransferFrom',
        args: [wallet.address, recipient, 1n],
      }),
    },
    {
      to: erc1155.address,
      value: 0n,
      data: encodeFunctionData({
        abi: erc1155.abi,
        functionName: 'safeTransferFrom',
        args: [wallet.address, recipient, 1n, 10n, '0x'],
      }),
    },
  ])

  await expectFailedOp(context, submit(context, operation), 'AA24 signature error')
  assert.equal(await erc20.read.balanceOf([wallet.address]), 100n)
  assert.equal((await nft.read.ownerOf([1n])).toLowerCase(), wallet.address.toLowerCase())
  assert.equal(await erc1155.read.balanceOf([wallet.address, 1n]), 10n)
  assert.equal(await erc20.read.balanceOf([recipient]), 0n)
  assert.equal(await nft.read.balanceOf([recipient]), 0n)
  assert.equal(await erc1155.read.balanceOf([recipient, 1n]), 0n)
})

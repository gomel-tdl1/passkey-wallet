import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ENTRY_POINT_ADDRESS,
  estimationSignature,
  getOperationHash,
  VERIFICATION_GAS_PADDING,
} from '@passkey-wallet/shared'
import { type Address, type Hex, parseAbi, parseEther } from 'viem'
import { toPackedUserOperation, type UserOperation } from 'viem/account-abstraction'
import { createPasskey } from './helpers/passkey.ts'
import {
  buildLocalOperation,
  type Context,
  createWallet,
  setup,
  signOperation,
} from './helpers/setup.ts'

// The origin the page runs on in the browser test. Only the shape of the signature matters here.
const ORIGIN = 'http://localhost'
// Returned by validateUserOp when the signature is not valid, as the EntryPoint reads it.
const SIG_VALIDATION_FAILED = 1n

const validateAbi = parseAbi([
  'function validateUserOp((address sender, uint256 nonce, bytes initCode, bytes callData, bytes32 accountGasLimits, uint256 preVerificationGas, bytes32 gasFees, bytes paymasterAndData, bytes signature) userOp, bytes32 userOpHash, uint256 missingAccountFunds) returns (uint256 validationData)',
])

// Runs the wallet's validateUserOp the way the EntryPoint calls it, and returns the gas it uses and
// the validation result.
async function validate(
  context: Context,
  sender: Address,
  operation: UserOperation<'0.9'>,
  signature: Hex,
) {
  const args = [
    toPackedUserOperation({ ...operation, signature }),
    getOperationHash(operation),
    0n,
  ] as const
  const request = {
    address: sender,
    abi: validateAbi,
    functionName: 'validateUserOp',
    args,
    account: ENTRY_POINT_ADDRESS,
  } as const
  const gas = await context.publicClient.estimateContractGas(request)
  const { result } = await context.publicClient.simulateContract(request)
  return { gas, result }
}

// Whole-call gas (base cost and calldata included): only the gaps between the paths matter.
test('the padding covers the gap between the placeholder and a real passkey signature', async (t) => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const operation = buildLocalOperation(context, wallet, { nonce: 0n, callData: '0x' })
  const hash = getOperationHash(operation)

  const real = await validate(
    context,
    wallet.address,
    operation,
    signOperation(passkey, operation).signature,
  )
  const placeholder = await validate(
    context,
    wallet.address,
    operation,
    estimationSignature(ORIGIN),
  )
  const withRealChallenge = await validate(
    context,
    wallet.address,
    operation,
    estimationSignature(ORIGIN, hash),
  )
  t.diagnostic(
    `gas: real ${real.gas}, placeholder ${placeholder.gas}, placeholder with the real hash ${withRealChallenge.gas}; padding ${VERIFICATION_GAS_PADDING}`,
  )

  // The real signature must validate, or the measurement would not be the real path.
  assert.equal(real.result, 0n)
  assert.equal(placeholder.result, SIG_VALIDATION_FAILED)
  assert.ok(
    placeholder.gas + VERIFICATION_GAS_PADDING >= real.gas,
    'the padded estimate is below a real validation',
  )
  assert.ok(
    withRealChallenge.gas - placeholder.gas <= VERIFICATION_GAS_PADDING,
    'the padding is below the gap to the real-challenge path',
  )
})

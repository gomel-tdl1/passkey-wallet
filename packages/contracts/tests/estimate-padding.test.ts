import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ENTRY_POINT_ADDRESS,
  estimationSignature,
  getOperationHash,
  VERIFICATION_GAS_PADDING,
} from '@passkey-wallet/shared'
import { type Hex, parseAbi, parseEther } from 'viem'
import { toPackedUserOperation } from 'viem/account-abstraction'
import { createPasskey } from './helpers/passkey.ts'
import {
  buildLocalOperation,
  type Context,
  createWallet,
  setup,
  signOperation,
} from './helpers/setup.ts'

// The origin the test pretends the page runs on. Only its length and shape matter to the gas.
const ORIGIN = 'http://localhost'
// A signature whose challenge is the real hash, so the wallet runs the whole P-256 check. It is the
// most gas a placeholder with this structure can cost.
const PLACEHOLDER_WITH_REAL_CHALLENGE_NOTE = 'the placeholder with the real hash as its challenge'

const validateAbi = parseAbi([
  'function validateUserOp((address sender, uint256 nonce, bytes initCode, bytes callData, bytes32 accountGasLimits, uint256 preVerificationGas, bytes32 gasFees, bytes paymasterAndData, bytes signature) userOp, bytes32 userOpHash, uint256 missingAccountFunds) returns (uint256)',
])

// Gas the wallet's validateUserOp uses for this signature, run as the EntryPoint calls it.
async function validationGas(
  context: Context,
  sender: `0x${string}`,
  operation: Parameters<typeof signOperation>[1],
  signature: Hex,
) {
  return context.publicClient.estimateContractGas({
    address: sender,
    abi: validateAbi,
    functionName: 'validateUserOp',
    args: [toPackedUserOperation({ ...operation, signature }), getOperationHash(operation), 0n],
    account: ENTRY_POINT_ADDRESS,
  })
}

test('the padding covers the gap between the placeholder and a real passkey signature', async (t) => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const operation = buildLocalOperation(context, wallet, { nonce: 0n, callData: '0x' })

  const real = await validationGas(
    context,
    wallet.address,
    operation,
    signOperation(passkey, operation).signature,
  )
  const placeholder = await validationGas(
    context,
    wallet.address,
    operation,
    estimationSignature(ORIGIN),
  )
  const withRealChallenge = await validationGas(
    context,
    wallet.address,
    operation,
    estimationSignature(ORIGIN, getOperationHash(operation)),
  )
  t.diagnostic(
    `real ${real}, placeholder ${placeholder}, ${PLACEHOLDER_WITH_REAL_CHALLENGE_NOTE} ${withRealChallenge}, padding ${VERIFICATION_GAS_PADDING}`,
  )

  assert.ok(
    placeholder + VERIFICATION_GAS_PADDING >= real,
    'the padded estimate is below a real validation',
  )
  assert.ok(
    withRealChallenge - placeholder <= VERIFICATION_GAS_PADDING,
    'the padding is below the gap to the real-challenge path',
  )
})

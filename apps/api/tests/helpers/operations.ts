import {
  buildOperation,
  encodeInitData,
  encodeWebAuthnSignature,
  getOperationHash,
  passkeyWalletAbi,
} from '@passkey-wallet/shared'
import { P256, WebAuthnP256 } from 'ox'
import {
  type Address,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  type Hex,
  isAddress,
  pad,
  toHex,
} from 'viem'
import { formatUserOperationRequest, type UserOperation } from 'viem/account-abstraction'

// A passkey made in memory. Only the test signs with it; the server sees just x and y.
export type Passkey = { privateKey: Hex; x: Hex; y: Hex }

export function newPasskey(): Passkey {
  const privateKey = P256.randomPrivateKey()
  const publicKey = P256.getPublicKey({ privateKey })
  return {
    privateKey,
    x: pad(toHex(publicKey.x), { size: 32 }),
    y: pad(toHex(publicKey.y), { size: 32 }),
  }
}

const GAS_AND_FEES = {
  gas: { callGasLimit: 300000n, verificationGasLimit: 1000000n, preVerificationGas: 100000n },
  fees: { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n },
}

// One plain ETH transfer. `deployWith` adds the factory fields for the wallet's first operation.
export function transfer(options: {
  sender: Address
  nonce?: bigint
  to?: Address
  value?: bigint
  deployWith?: Passkey
}): UserOperation<'0.9'> {
  const { deployWith } = options
  return buildOperation({
    sender: options.sender,
    nonce: options.nonce ?? 0n,
    to: options.to ?? '0x00000000000000000000000000000000000000bb',
    value: options.value ?? 10n ** 16n,
    ...GAS_AND_FEES,
    deploy: deployWith ? { initData: encodeInitData(deployWith.x, deployWith.y) } : undefined,
  })
}

// Signs the operation hash the way a browser passkey does: flag 5, user present and verified.
export function signOperation(
  operation: UserOperation<'0.9'>,
  passkey: Passkey,
): UserOperation<'0.9'> {
  const { metadata, payload } = WebAuthnP256.getSignPayload({
    challenge: getOperationHash(operation),
    origin: 'http://localhost',
    rpId: 'localhost',
    flag: 5,
  })
  const { r, s } = P256.sign({ payload, privateKey: passkey.privateKey, hash: true })
  return { ...operation, signature: encodeWebAuthnSignature({ metadata, signature: { r, s } }) }
}

// The JSON-RPC hex form that the page sends to POST /transfers.
export function rpcForm(operation: UserOperation<'0.9'>): Record<string, unknown> {
  return { ...formatUserOperationRequest(operation) }
}

export type Call = { to: Address; value: bigint; data: Hex }

// Calldata for execute() with any list of calls, including the ones buildOperation never makes.
export function executeCalldata(calls: Call[]): Hex {
  const executionData = encodeAbiParameters(
    [
      {
        type: 'tuple[]',
        components: [
          { name: 'to', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'data', type: 'bytes' },
        ],
      },
    ],
    [calls],
  )
  return encodeFunctionData({
    abi: passkeyWalletAbi,
    functionName: 'execute',
    args: [pad('0x01', { dir: 'right', size: 32 }), executionData],
  })
}

// The address with the case of one letter flipped: mixed case that is not the checksum. viem's
// strict check refuses it, and the value is the same address in lower case.
export function wrongChecksum(address: string): string {
  const characters = [...getAddress(address)]
  const index = characters.findIndex((character, i) => i > 1 && /[a-fA-F]/.test(character))
  const letter = characters[index] ?? ''
  characters[index] = letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase()
  const result = characters.join('')
  if (isAddress(result, { strict: true }))
    throw new Error('the helper did not make a wrong checksum')
  return result
}

import {
  buildOperation,
  encodeInitData,
  encodeWebAuthnSignature,
  getOperationHash,
} from '@passkey-wallet/shared'
import { signChallenge, TEST_GAS_AND_FEES, type TestPasskey } from '@passkey-wallet/shared/testing'
import { type Address, getAddress, isAddress } from 'viem'
import { formatUserOperationRequest, type UserOperation } from 'viem/account-abstraction'

const DEFAULT_RECIPIENT: Address = '0x00000000000000000000000000000000000000bb'
const DEFAULT_VALUE = 10n ** 16n

// One plain ETH transfer. `deployWith` adds the factory fields for the wallet's first operation.
export function transfer(options: {
  sender: Address
  nonce?: bigint
  to?: Address
  value?: bigint
  deployWith?: TestPasskey
}): UserOperation<'0.9'> {
  const { deployWith } = options
  return buildOperation({
    sender: options.sender,
    nonce: options.nonce ?? 0n,
    to: options.to ?? DEFAULT_RECIPIENT,
    value: options.value ?? DEFAULT_VALUE,
    ...TEST_GAS_AND_FEES,
    deploy: deployWith ? { initData: encodeInitData(deployWith.x, deployWith.y) } : undefined,
  })
}

// Signs the operation hash the way a browser passkey does: user present and verified.
export function signOperation(
  operation: UserOperation<'0.9'>,
  passkey: TestPasskey,
): UserOperation<'0.9'> {
  const result = signChallenge(passkey.privateKey, getOperationHash(operation))
  return { ...operation, signature: encodeWebAuthnSignature(result) }
}

// The JSON-RPC hex form that the page sends to POST /transfers.
export function rpcForm(operation: UserOperation<'0.9'>): Record<string, unknown> {
  return { ...formatUserOperationRequest(operation) }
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

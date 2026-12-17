import { parseAbi } from 'viem'
import { entryPoint09Abi } from 'viem/account-abstraction'

export const accountFactoryAbi = parseAbi([
  'function predictAddress(bytes initData) view returns (address)',
  'function cloneAndInitialize(bytes initData) returns (address)',
])

export const passkeyWalletAbi = parseAbi([
  'function initializeWebAuthn(bytes32 x, bytes32 y)',
  'function execute(bytes32 mode, bytes executionData) payable',
  'function signer() view returns (bytes32, bytes32)',
  'function getNonce() view returns (uint256)',
])

export const entryPointAbi = entryPoint09Abi

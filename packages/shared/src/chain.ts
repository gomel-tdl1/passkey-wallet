import { type Address, getAddress } from 'viem'
import deployed from '../../contracts/ignition/deployments/chain-11155111/deployed_addresses.json' with {
  type: 'json',
}

export { sepolia as chain } from 'viem/chains'

export const CHAIN_ID = 11155111
export const ENTRY_POINT_ADDRESS: Address = '0x433709009B8330FDa32311DF1C2AFA402eD8D009'

// Written by the spec 001 deployment. Never type these two addresses by hand.
export const FACTORY_ADDRESS: Address = getAddress(deployed['PasskeyWalletModule#AccountFactory'])
export const IMPLEMENTATION_ADDRESS: Address = getAddress(
  deployed['PasskeyWalletModule#PasskeyWallet'],
)

// The EntryPoint's nonce key. The app uses only key 0, so its operations run one after another.
export const NONCE_KEY = 0n

// Etherscan's Sepolia site. The API and the page link transfers and wallets to it.
export const ETHERSCAN_URL = 'https://sepolia.etherscan.io'

export function etherscanTransactionUrl(hash: string): string {
  return `${ETHERSCAN_URL}/tx/${hash}`
}

export function etherscanAddressUrl(address: string): string {
  return `${ETHERSCAN_URL}/address/${address}`
}

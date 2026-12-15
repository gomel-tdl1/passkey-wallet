import hardhatToolboxViem from '@nomicfoundation/hardhat-toolbox-viem'
import { configVariable, defineConfig } from 'hardhat/config'

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: {
    version: '0.8.34',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'osaka',
    },
  },
  paths: {
    tests: {
      nodejs: './tests',
    },
  },
  networks: {
    local: {
      type: 'edr-simulated',
      chainType: 'l1',
      chainId: 11155111,
    },
    sepolia: {
      type: 'http',
      chainType: 'l1',
      url: configVariable('SEPOLIA_RPC_URL'),
      accounts: [configVariable('SEPOLIA_PRIVATE_KEY')],
    },
  },
})

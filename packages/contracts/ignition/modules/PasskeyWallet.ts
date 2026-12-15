import { buildModule } from '@nomicfoundation/hardhat-ignition/modules'

// Deploys the shared wallet implementation, then the factory that makes one clone of it per passkey.
// The factory gets the implementation's address because every clone it makes copies that contract.
// The test tokens are not deployed here; they exist only for tests.
export default buildModule('PasskeyWalletModule', (m) => {
  const implementation = m.contract('PasskeyWallet')
  const factory = m.contract('AccountFactory', [implementation])

  return { implementation, factory }
})

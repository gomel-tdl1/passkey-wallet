import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { CreateWallet } from '../create/CreateWallet.tsx'
import { isPasskeySupported } from '../passkey/index.ts'
import { Start } from '../start/Start.tsx'
import { Unsupported } from '../start/Unsupported.tsx'
import { WalletView } from '../wallet/WalletView.tsx'

type Screen = { name: 'start' } | { name: 'create' } | { name: 'wallet'; wallet: WalletRecord }

// Which screen the visitor is on. The passkey ID and the address live only in this state.
export function WalletFlow() {
  const [screen, setScreen] = useState<Screen>({ name: 'start' })
  const showWallet = (wallet: WalletRecord) => setScreen({ name: 'wallet', wallet })

  if (!isPasskeySupported()) return <Unsupported />
  if (screen.name === 'create') {
    return <CreateWallet onSaved={showWallet} onCancel={() => setScreen({ name: 'start' })} />
  }
  if (screen.name === 'wallet') return <WalletView wallet={screen.wallet} />
  return <Start onCreate={() => setScreen({ name: 'create' })} onOpened={showWallet} />
}

import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { CreateWalletPage } from '@/pages/create-wallet/index.ts'
import { StartPage, UnsupportedPage } from '@/pages/start/index.ts'
import { WalletPage } from '@/pages/wallet/index.ts'
import { isPasskeySupported } from '@/shared/lib/passkey/index.ts'

type Screen = { name: 'start' } | { name: 'create' } | { name: 'wallet'; wallet: WalletRecord }

// Which screen the visitor is on. The passkey ID and the address live only in this state.
export function WalletFlow() {
  const [screen, setScreen] = useState<Screen>({ name: 'start' })
  const showWallet = (wallet: WalletRecord) => setScreen({ name: 'wallet', wallet })
  const showStart = () => setScreen({ name: 'start' })

  if (!isPasskeySupported()) return <UnsupportedPage />
  if (screen.name === 'create')
    return <CreateWalletPage onSaved={showWallet} onCancel={showStart} />
  if (screen.name === 'wallet') return <WalletPage wallet={screen.wallet} />
  return <StartPage onCreate={() => setScreen({ name: 'create' })} onOpened={showWallet} />
}

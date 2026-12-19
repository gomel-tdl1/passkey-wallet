import type { WalletRecord } from '@passkey-wallet/shared'
import { OpenWalletButton, OpenWalletStatus, useOpenWallet } from '@/features/open-wallet/index.ts'
import { Button } from '@/shared/ui/index.ts'

type Props = { onCreate: () => void; onOpened: (wallet: WalletRecord) => void }

// The first screen. Both buttons wait while the passkey prompt of "Open my wallet" is open.
export function StartPage({ onCreate, onOpened }: Props) {
  const opening = useOpenWallet(onOpened)

  return (
    <section>
      <h1 className="text-2xl font-semibold">Passkey wallet</h1>
      <p className="mt-2 text-stone-700">
        Make a Sepolia test wallet with Face ID, Touch ID or your device PIN. No password, and no
        seed phrase.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button onClick={onCreate} disabled={opening.isPending}>
          Create a wallet
        </Button>
        <OpenWalletButton opening={opening} />
      </div>
      <OpenWalletStatus opening={opening} />
    </section>
  )
}

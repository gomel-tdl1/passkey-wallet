import type { WalletRecord } from '@passkey-wallet/shared'
import { FundWallet } from '@/features/fund-wallet/index.ts'
import { SendTransfer } from '@/features/send-transfer/index.ts'

// The wallet screen: fund it, then send from it. The features hold their own steps.
export function WalletPage({ wallet }: { wallet: WalletRecord }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">Your wallet</h1>
      <div className="mt-6">
        <FundWallet wallet={wallet} />
      </div>
      <SendTransfer wallet={wallet} />
    </div>
  )
}

import type { WalletRecord } from '@passkey-wallet/shared'
import { useRecipientGuard } from '@/features/check-recipient/index.ts'
import { FundWallet } from '@/features/fund-wallet/index.ts'
import { SendTransfer } from '@/features/send-transfer/index.ts'

// The wallet screen: fund it, then send from it. The features hold their own steps. The page joins
// the recipient check to the send form, because one feature may not import another.
export function WalletPage({ wallet }: { wallet: WalletRecord }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">Your wallet</h1>
      <div className="mt-6">
        <FundWallet wallet={wallet} />
      </div>
      <SendTransfer wallet={wallet} useRecipientGuard={useRecipientGuard} />
    </div>
  )
}

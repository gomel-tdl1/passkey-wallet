import type { WalletRecord } from '@passkey-wallet/shared'
import { useSendScreen } from '../model/useSendScreen.ts'
import { SendForm } from './SendForm.tsx'
import { SendStatus } from './SendStatus.tsx'

// The send screen: the form, the fee, and the status of the transfer once it is signed.
export function SendTransfer({ wallet }: { wallet: WalletRecord }) {
  const screen = useSendScreen(wallet)

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Send</h2>
      <SendForm
        recipient={screen.recipient}
        amount={screen.amount}
        onRecipientChange={screen.setRecipient}
        onAmountChange={screen.setAmount}
        fee={screen.fee}
        feeFailed={screen.feeFailed}
        onRetryFee={screen.retryFee}
        notice={screen.notice}
        canSend={screen.canSend}
        balanceEmpty={screen.balanceEmpty}
        onSend={screen.onSend}
      />
      <SendStatus wallet={wallet} sending={screen.sending} />
    </section>
  )
}

import type { WalletRecord } from '@passkey-wallet/shared'
import type { UseRecipientGuard } from '../model/recipientGuard.ts'
import { useSendScreen } from '../model/useSendScreen.ts'
import { SendForm } from './SendForm.tsx'
import { SendStatus } from './SendStatus.tsx'

// The send screen: the form, the fee, and the status of the transfer once it is signed. The page can
// pass a recipient guard, which checks the recipient before the passkey prompt.
export function SendTransfer({
  wallet,
  useRecipientGuard,
}: {
  wallet: WalletRecord
  useRecipientGuard?: UseRecipientGuard
}) {
  const screen = useSendScreen(wallet, useRecipientGuard)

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
        recipientPanel={screen.recipientPanel}
        onSend={screen.onSend}
      />
      <SendStatus wallet={wallet} sending={screen.sending} />
    </section>
  )
}

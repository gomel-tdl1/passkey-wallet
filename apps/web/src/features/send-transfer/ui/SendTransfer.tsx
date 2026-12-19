import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { formatEther } from 'viem'
import { useWalletBalance } from '@/entities/wallet/index.ts'
import { parseTransferForm } from '../model/checkTransfer.ts'
import { useSendTransfer } from '../model/useSendTransfer.ts'
import { useTransferQuote } from '../model/useTransferQuote.ts'
import { SendForm } from './SendForm.tsx'
import { SendStatus } from './SendStatus.tsx'

const FEE_PENDING_MESSAGE = 'The fee is still being worked out. Try again in a moment.'
const QUOTE_FAILED_MESSAGE =
  'We could not work out the fee for this transfer. Check the recipient and amount, then try again.'

// The send screen: the form, the fee, and the status of the transfer once it is signed.
export function SendTransfer({ wallet }: { wallet: WalletRecord }) {
  const balance = useWalletBalance(wallet.address).data
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [formMessage, setFormMessage] = useState<string>()
  const form = parseTransferForm(recipient, amount)
  const quote = useTransferQuote(wallet, form.ok ? { to: form.to, value: form.value } : undefined)
  const sending = useSendTransfer(wallet, balance)

  function onSend() {
    if (!form.ok) {
      setFormMessage(form.message)
      return
    }
    if (!quote.data) {
      setFormMessage(FEE_PENDING_MESSAGE)
      return
    }
    setFormMessage(undefined)
    void sending.send({ to: form.to, value: form.value }, quote.data)
  }

  const fee = form.ok && quote.data ? feeText(quote.data.maxFee) : undefined
  const sendNotice = sending.state.kind === 'form' ? sending.state.notice : undefined
  const quoteNotice = quote.isError && form.ok ? QUOTE_FAILED_MESSAGE : undefined
  const notice = formMessage ?? sendNotice ?? quoteNotice

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Send</h2>
      <SendForm
        recipient={recipient}
        amount={amount}
        onRecipientChange={setRecipient}
        onAmountChange={setAmount}
        fee={fee}
        notice={notice}
        canSend={balance !== undefined && balance > 0n && sending.state.kind === 'form'}
        balanceEmpty={balance === 0n}
        onSend={onSend}
      />
      <SendStatus wallet={wallet} sending={sending} />
    </section>
  )
}

function feeText(maxFee: bigint): string {
  return `Network fee: up to ${formatEther(maxFee)} ETH, paid by you`
}

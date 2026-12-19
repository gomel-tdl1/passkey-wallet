import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { formatEther } from 'viem'
import { useWalletBalance } from '@/entities/wallet/index.ts'
import { parseTransferForm } from './checkTransfer.ts'
import { type SendState, useSendTransfer } from './useSendTransfer.ts'
import { useTransferQuote } from './useTransferQuote.ts'

const FEE_PENDING_MESSAGE = 'The fee is still being worked out. Try again in a moment.'
const QUOTE_FAILED_MESSAGE =
  'We could not work out the fee for this transfer. Check the recipient and amount, then try again.'

// The message under the form: one about the form itself, then the send's, then the fee's.
function noticeOf(formMessage: string | undefined, send: SendState, quoteFailed: boolean) {
  if (formMessage) return formMessage
  if (send.kind === 'form' && send.notice) return send.notice
  return quoteFailed ? QUOTE_FAILED_MESSAGE : undefined
}

// Everything the send screen shows and does: the form values, the fee, the send, and its status.
export function useSendScreen(wallet: WalletRecord) {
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

  return {
    sending,
    recipient,
    amount,
    setRecipient,
    setAmount,
    fee: form.ok && quote.data ? feeTextOf(quote.data.maxFee) : undefined,
    notice: noticeOf(formMessage, sending.state, quote.isError && form.ok),
    canSend: balance !== undefined && balance > 0n && sending.state.kind === 'form',
    balanceEmpty: balance === 0n,
    onSend,
  }
}

// The fee is labelled as the most it can cost, so the visitor never reads it as a fixed price.
function feeTextOf(maxFee: bigint): string {
  return `Network fee: up to ${formatEther(maxFee)} ETH, paid by you`
}

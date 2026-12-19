import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { formatEther } from 'viem'
import { useWalletBalance } from '@/entities/wallet/index.ts'
import { checkAffordable, parseTransferForm } from './checkTransfer.ts'
import { isQuoteRecent } from './quoteAge.ts'
import { type SendState, useSendTransfer } from './useSendTransfer.ts'
import { type TransferQuote, useTransferQuote } from './useTransferQuote.ts'

const FEE_PENDING_MESSAGE = 'The fee is still being worked out. Try again in a moment.'
const FEE_UPDATING_MESSAGE = 'The fee is being updated. Press Send again in a moment.'
const QUOTE_FAILED_MESSAGE =
  'We could not work out the fee for this transfer. Check the recipient and amount, then try again.'

// The message under the form: one about the form itself, the amount, then the send's.
function noticeOf(
  formMessage: string | undefined,
  amountNotice: string | undefined,
  send: SendState,
) {
  if (formMessage) return formMessage
  if (amountNotice) return amountNotice
  if (send.kind === 'form') return send.notice
  return undefined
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

  // The amount is checked on its own, so the shortfall shows before the fee is known.
  const amountNotice = amountShortfall(
    form.ok ? form.value : undefined,
    balance,
    quote.data?.maxFee,
  )
  const feeFailed = form.ok && quote.isError

  const onSend = () => sendFromForm(form, quote, sending, setFormMessage)

  return {
    sending,
    recipient,
    amount,
    setRecipient,
    setAmount,
    fee: form.ok && quote.data ? feeTextOf(quote.data.maxFee) : undefined,
    notice: noticeOf(formMessage, amountNotice, sending.state),
    feeFailed: feeFailed ? QUOTE_FAILED_MESSAGE : undefined,
    retryFee: () => void quote.refetch(),
    canSend: balance !== undefined && balance > 0n && sending.state.kind === 'form',
    balanceEmpty: balance === 0n,
    onSend,
  }
}

// Sends the form's transfer, or sets the message that says why it cannot be sent yet.
function sendFromForm(
  form: ReturnType<typeof parseTransferForm>,
  quote: QuoteState & { data?: TransferQuote },
  sending: Pick<ReturnType<typeof useSendTransfer>, 'send'>,
  setFormMessage: (message: string | undefined) => void,
): void {
  if (!form.ok) {
    setFormMessage(form.message)
    return
  }
  const blocked = blockedBecause(quote, Date.now())
  if (blocked || !quote.data) {
    // A failed fee is explained by the fee message with Try again, so the form repeats nothing.
    setFormMessage(quote.isError ? undefined : blocked)
    return
  }
  setFormMessage(undefined)
  void sending.send({ to: form.to, value: form.value }, quote.data)
}

// The message when the wallet cannot pay the amount and the fee known so far. Undefined when it can.
function amountShortfall(
  amount: bigint | undefined,
  balance: bigint | undefined,
  maxFee: bigint | undefined,
): string | undefined {
  if (amount === undefined || balance === undefined) return undefined
  const check = checkAffordable({ balance, amount, maxFee })
  return check.ok ? undefined : check.message
}

type QuoteState = {
  data?: TransferQuote
  isError: boolean
  dataUpdatedAt: number
}

// The reason Send cannot run now, in the words the page shows. Undefined when a fee can be signed.
// A fee that is too old is refused. If its refresh has failed, the page says so, rather than asking the
// visitor to wait for an update that is not coming.
function blockedBecause(quote: QuoteState, now: number): string | undefined {
  if (!quote.data) return quote.isError ? QUOTE_FAILED_MESSAGE : FEE_PENDING_MESSAGE
  if (isQuoteRecent(quote.dataUpdatedAt, now)) return undefined
  return quote.isError ? QUOTE_FAILED_MESSAGE : FEE_UPDATING_MESSAGE
}

// The fee is labelled as the most it can cost, so the visitor never reads it as a fixed price.
function feeTextOf(maxFee: bigint): string {
  return `Network fee: up to ${formatEther(maxFee)} ETH, paid by you`
}

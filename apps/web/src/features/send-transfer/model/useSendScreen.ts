import type { WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { type Address, formatEther } from 'viem'
import { useWalletBalance } from '@/entities/wallet/index.ts'
import { checkAffordable, checkRecipient, parseTransferForm } from './checkTransfer.ts'
import { isQuoteRecent } from './quoteAge.ts'
import {
  type RecipientGuard,
  type UseRecipientGuard,
  withoutRecipientGuard,
} from './recipientGuard.ts'
import { type SendState, useSendTransfer } from './useSendTransfer.ts'
import { type TransferQuote, useTransferQuote } from './useTransferQuote.ts'

const FEE_PENDING_MESSAGE = 'The fee is still being worked out. Try again in a moment.'
const FEE_UPDATING_MESSAGE = 'The fee is being updated. Press Send again in a moment.'
const RECIPIENT_CHECKING_MESSAGE =
  'The recipient is still being checked. Press Send again in a moment.'
const QUOTE_FAILED_MESSAGE =
  'We could not work out the fee for this transfer. Check the recipient and amount, then try again.'

// The recipient as an address, once it is a valid one. The guard checks only a valid address.
function addressOf(recipient: string): Address | undefined {
  const check = checkRecipient(recipient)
  return check.ok ? check.address : undefined
}

// The message under the form, and what the last Send press did. The check message shows only while
// the check of the same recipient is still running, so it never follows a Send press to another one.
function useFormMessage(currentAddress: Address | undefined, checking: boolean) {
  const [formMessage, setFormMessage] = useState<string>()
  const [waitedForAddress, setWaitedForAddress] = useState<Address>()
  const waitedForCurrent = waitedForAddress !== undefined && waitedForAddress === currentAddress
  return {
    message: checking && waitedForCurrent ? RECIPIENT_CHECKING_MESSAGE : formMessage,
    attempt: { setFormMessage, setWaitedForAddress },
  }
}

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
export function useSendScreen(
  wallet: WalletRecord,
  useRecipientGuard: UseRecipientGuard = withoutRecipientGuard,
) {
  const balance = useWalletBalance(wallet.address).data
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const form = parseTransferForm(recipient, amount)
  const quote = useTransferQuote(wallet, form.ok ? { to: form.to, value: form.value } : undefined)
  const sending = useSendTransfer(wallet, balance)
  const address = addressOf(recipient)
  const guard = useRecipientGuard({ address, fillRecipient: setRecipient })
  const messages = useFormMessage(address, guard.mustWait)

  // The amount is checked on its own, so the shortfall shows before the fee is known.
  const amountNotice = amountShortfall(
    form.ok ? form.value : undefined,
    balance,
    quote.data?.maxFee,
  )

  return {
    sending,
    recipient,
    amount,
    setRecipient,
    setAmount,
    fee: form.ok && quote.data ? feeTextOf(quote.data.maxFee) : undefined,
    notice: noticeOf(messages.message, amountNotice, sending.state),
    feeFailed: form.ok && quote.isError ? QUOTE_FAILED_MESSAGE : undefined,
    retryFee: () => void quote.refetch(),
    canSend:
      balance !== undefined && balance > 0n && sending.state.kind === 'form' && !guard.blocked,
    balanceEmpty: balance === 0n,
    recipientPanel: guard.panel,
    onSend: () => sendFromForm(form, quote, sending, guard, messages.attempt),
  }
}

// The fee Send may sign, or the message the form shows instead. A failed fee gives no message here:
// the fee block already says so, with Try again.
type FeeGate = { ok: true; quote: TransferQuote } | { ok: false; message?: string }

function feeGate(quote: QuoteState & { data?: TransferQuote }, now: number): FeeGate {
  if (!quote.data) return { ok: false, message: quote.isError ? undefined : FEE_PENDING_MESSAGE }
  if (isQuoteRecent(quote.dataUpdatedAt, now)) return { ok: true, quote: quote.data }
  return { ok: false, message: quote.isError ? undefined : FEE_UPDATING_MESSAGE }
}

type SendAttemptUi = {
  setFormMessage: (message: string | undefined) => void
  setWaitedForAddress: (address: Address | undefined) => void
}

// Sends the form's transfer, or sets the message that says why it cannot be sent yet. A blocked
// recipient sets no message: the warning above the field already says why.
function sendFromForm(
  form: ReturnType<typeof parseTransferForm>,
  quote: QuoteState & { data?: TransferQuote },
  sending: Pick<ReturnType<typeof useSendTransfer>, 'send'>,
  guard: Pick<RecipientGuard, 'blocked' | 'mustWait'>,
  ui: SendAttemptUi,
): void {
  ui.setWaitedForAddress(undefined)
  if (!form.ok) {
    ui.setFormMessage(form.message)
    return
  }
  if (guard.blocked) return
  if (guard.mustWait) {
    ui.setFormMessage(undefined)
    ui.setWaitedForAddress(form.to)
    return
  }
  const gate = feeGate(quote, Date.now())
  if (!gate.ok) {
    ui.setFormMessage(gate.message)
    return
  }
  ui.setFormMessage(undefined)
  void sending.send({ to: form.to, value: form.value }, gate.quote)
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

// The fee is labelled as the most it can cost, so the visitor never reads it as a fixed price.
function feeTextOf(maxFee: bigint): string {
  return `Network fee: up to ${formatEther(maxFee)} ETH, paid by you`
}

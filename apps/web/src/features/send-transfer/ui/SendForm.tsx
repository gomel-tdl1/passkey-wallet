import type { ReactNode } from 'react'
import { Alert, Button } from '@/shared/ui/index.ts'

type Props = {
  recipient: string
  amount: string
  onRecipientChange: (value: string) => void
  onAmountChange: (value: string) => void
  fee?: string
  feeFailed?: string
  onRetryFee: () => void
  notice?: string
  canSend: boolean
  balanceEmpty: boolean
  recipientPanel?: ReactNode
  onSend: () => void
}

// The recipient, the amount, and the fee. Send is disabled while the balance is empty, so the
// message under it explains why.
export function SendForm(props: Props) {
  const { recipient, amount, fee, feeFailed, notice, canSend, balanceEmpty, onSend } = props
  return (
    <form
      className="mt-4 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}
    >
      <label htmlFor="recipient" className="flex flex-col gap-1 text-stone-700">
        Recipient
        <input
          id="recipient"
          className="rounded border border-stone-300 p-3 font-mono text-sm text-stone-900"
          value={recipient}
          onChange={(event) => props.onRecipientChange(event.target.value)}
          autoComplete="off"
        />
      </label>
      {props.recipientPanel}
      <label htmlFor="amount" className="flex flex-col gap-1 text-stone-700">
        Amount (ETH)
        <input
          id="amount"
          inputMode="decimal"
          className="rounded border border-stone-300 p-3 text-stone-900"
          value={amount}
          onChange={(event) => props.onAmountChange(event.target.value)}
          autoComplete="off"
        />
      </label>
      {fee && <p className="text-stone-700">{fee}</p>}
      {feeFailed && (
        <div className="flex flex-col gap-2">
          <Alert>{feeFailed}</Alert>
          <Button variant="secondary" onClick={props.onRetryFee}>
            Try again
          </Button>
        </div>
      )}
      <Button type="submit" disabled={!canSend}>
        Send
      </Button>
      {balanceEmpty && (
        <p className="text-stone-700">Add test ETH to this wallet before you send.</p>
      )}
      {notice && <Alert>{notice}</Alert>}
    </form>
  )
}

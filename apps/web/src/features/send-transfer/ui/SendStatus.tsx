import type { WalletRecord } from '@passkey-wallet/shared'
import { etherscanAddressUrl, etherscanTransactionUrl } from '@passkey-wallet/shared'
import type { TransferView } from '@/entities/transfer/index.ts'
import { Button, WaitingForPasskey } from '@/shared/ui/index.ts'
import type { SendState } from '../model/useSendTransfer.ts'

// The messages say only what happened. "sent" appears only once the status is succeeded.
const SUCCEEDED_MESSAGE = 'Transfer sent.'
const FAILED_MESSAGE = 'Transfer failed. Only the network fee was spent.'
const NOT_SENT_MESSAGE = 'Not sent. No ETH was spent.'
const WAITING_MESSAGE = 'Waiting for a block'
const UNKNOWN_MESSAGE =
  'We could not tell whether the transfer was sent. The page will not sign again. Send the same signed transfer again only if you want to, and it can go through only once.'

type Sending = {
  state: SendState
  view: TransferView | undefined
  sendAgain: () => void
  startNewTransfer: () => void
}

// What the status block shows. A failed transfer with no transaction never reached the chain, so it
// is not a failure of a sent transfer: nothing was sent.
function statusOf(state: SendState, view: TransferView | undefined) {
  if (view?.status === 'succeeded' && view.transactionHash) return 'succeeded'
  if (view?.status === 'failed') return view.transactionHash ? 'failed' : 'notSent'
  if (state.kind === 'unknown' && view === undefined) return 'unknown'
  return 'waiting'
}

const FINAL_STATUSES = ['succeeded', 'failed', 'notSent']

// Shown below the form: the passkey wait, then the status of the transfer that was sent.
export function SendStatus({ wallet, sending }: { wallet: WalletRecord; sending: Sending }) {
  const { state, view } = sending
  if (state.kind === 'signing') return <WaitingForPasskey />
  if (state.kind === 'posting') return <p className="mt-4 text-stone-700">Sending…</p>
  if (state.kind !== 'sent' && state.kind !== 'unknown') return null

  const status = statusOf(state, view)
  return (
    <div className="mt-4 flex flex-col gap-3">
      {status === 'succeeded' && view?.transactionHash && (
        <>
          <p className="font-medium">{SUCCEEDED_MESSAGE}</p>
          <a
            className="underline"
            href={etherscanTransactionUrl(view.transactionHash)}
            target="_blank"
            rel="noopener noreferrer"
          >
            View on Etherscan
          </a>
        </>
      )}
      {status === 'failed' && <p className="font-medium text-red-800">{FAILED_MESSAGE}</p>}
      {status === 'notSent' && <p className="font-medium text-red-800">{NOT_SENT_MESSAGE}</p>}
      {status === 'waiting' && (
        <>
          <p className="text-stone-700">{WAITING_MESSAGE}</p>
          <a
            className="underline"
            href={etherscanAddressUrl(wallet.address)}
            target="_blank"
            rel="noopener noreferrer"
          >
            View wallet on Etherscan
          </a>
        </>
      )}
      {status === 'unknown' && (
        <>
          <p className="text-stone-700">{UNKNOWN_MESSAGE}</p>
          <Button variant="secondary" onClick={sending.sendAgain}>
            Send again
          </Button>
        </>
      )}
      {FINAL_STATUSES.includes(status) && (
        <Button variant="text" onClick={sending.startNewTransfer}>
          New transfer
        </Button>
      )}
    </div>
  )
}

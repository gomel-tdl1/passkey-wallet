import type { WalletRecord } from '@passkey-wallet/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { Address } from 'viem'
import {
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_NOT_FOUND,
  HTTP_UNPROCESSABLE,
  postTransfer,
  type TransferView,
  useTransferStatus,
} from '@/entities/transfer/index.ts'
import { isPasskeyCancelled } from '@/shared/lib/passkey/index.ts'
import { checkAffordable } from './checkTransfer.ts'
import { type SignedTransfer, signTransfer } from './signTransfer.ts'
import type { TransferQuote } from './useTransferQuote.ts'

const PASSKEY_FAILED_MESSAGE = 'The passkey could not sign the transfer. Nothing was sent.'

// Each answer that means the server did not take the transfer. The visitor can try again with a
// new signature, because nothing was stored or sent.
const REFUSED_MESSAGES: Record<number, string> = {
  [HTTP_BAD_REQUEST]: 'The transfer or its signature was refused. Nothing was sent.',
  [HTTP_NOT_FOUND]: 'This wallet is not known to the server. Nothing was sent.',
  [HTTP_CONFLICT]: 'The wallet has a transfer in progress or its nonce changed. Nothing was sent.',
  [HTTP_UNPROCESSABLE]: 'The bundler refused the transfer. Nothing was sent.',
}

// Where the send is. "unknown" means the server may have stored the transfer: the page follows it by
// its hash and sends the same signed operation again only when the visitor asks.
export type SendState =
  | { kind: 'form'; notice?: string }
  | { kind: 'signing' }
  | { kind: 'posting'; signed: SignedTransfer }
  | { kind: 'sent'; signed: SignedTransfer; accepted: TransferView }
  | { kind: 'unknown'; signed: SignedTransfer }

type Update = (state: SendState) => void

const FORM: SendState = { kind: 'form' }

// Sends a signed operation and reports the state it leads to. A refusal means nothing was sent. Any
// failure to get an answer leaves the outcome unknown, so the caller must not sign again.
async function postSigned(signed: SignedTransfer, update: Update): Promise<void> {
  update({ kind: 'posting', signed })
  try {
    const answer = await postTransfer(signed.rpc)
    if (answer.kind === 'accepted') {
      update({ kind: 'sent', signed, accepted: answer.view })
    } else {
      update({ kind: 'form', notice: REFUSED_MESSAGES[answer.status] })
    }
  } catch {
    // A network error or a server error: the server may have stored the transfer.
    update({ kind: 'unknown', signed })
  }
}

// The page says why before the passkey prompt, so nothing is signed that cannot be paid for.
function notAffordable(
  balance: bigint | undefined,
  intent: { value: bigint },
  quote: TransferQuote,
): string | undefined {
  const affordable = checkAffordable({
    balance: balance ?? 0n,
    amount: intent.value,
    maxFee: quote.maxFee,
  })
  return affordable.ok ? undefined : affordable.message
}

// Asks the passkey to sign once. A cancelled prompt sends nothing and shows nothing: the form is
// simply there again.
async function signOnce(
  wallet: WalletRecord,
  intent: { to: Address; value: bigint },
  quote: TransferQuote,
  update: Update,
): Promise<SignedTransfer | undefined> {
  update({ kind: 'signing' })
  try {
    return await signTransfer(wallet, intent, quote)
  } catch (error) {
    const notice = isPasskeyCancelled(error) ? undefined : PASSKEY_FAILED_MESSAGE
    update({ kind: 'form', notice })
    return undefined
  }
}

// The checks before the passkey prompt, then one signature, then the post.
async function sendTransfer(
  wallet: WalletRecord,
  balance: bigint | undefined,
  intent: { to: Address; value: bigint },
  quote: TransferQuote,
  update: Update,
): Promise<void> {
  const notice = notAffordable(balance, intent, quote)
  if (notice !== undefined) {
    update({ kind: 'form', notice })
    return
  }
  const signed = await signOnce(wallet, intent, quote, update)
  if (signed) await postSigned(signed, update)
}

// One send at a time. The passkey signs once per transfer; a retry only sends that signature again.
export function useSendTransfer(wallet: WalletRecord, balance: bigint | undefined) {
  const [state, setState] = useState<SendState>(FORM)
  const queryClient = useQueryClient()
  const followedHash =
    state.kind === 'sent' || state.kind === 'unknown' ? state.signed.hash : undefined
  const status = useTransferStatus(followedHash)
  const view = status.data ?? (state.kind === 'sent' ? state.accepted : undefined)

  function startNewTransfer() {
    setState(FORM)
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    void queryClient.invalidateQueries({ queryKey: ['transfer-quote'] })
  }

  return {
    state,
    view,
    send: (intent: { to: Address; value: bigint }, quote: TransferQuote) =>
      sendTransfer(wallet, balance, intent, quote, setState),
    sendAgain: () => {
      if (state.kind === 'unknown') void postSigned(state.signed, setState)
    },
    startNewTransfer,
  }
}

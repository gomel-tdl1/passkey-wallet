import type { WalletRecord } from '@passkey-wallet/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { Address } from 'viem'
import {
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_NOT_FOUND,
  HTTP_UNPROCESSABLE,
  isFinalStatus,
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

const FORM: SendState = { kind: 'form' }

// One send at a time. The passkey signs once per transfer; a retry only sends that signature again.
export function useSendTransfer(wallet: WalletRecord, balance: bigint | undefined) {
  const [state, setState] = useState<SendState>(FORM)
  const queryClient = useQueryClient()
  const followedHash =
    state.kind === 'sent' || state.kind === 'unknown' ? state.signed.hash : undefined
  const status = useTransferStatus(followedHash)
  const view = status.data ?? (state.kind === 'sent' ? state.accepted : undefined)

  async function post(signed: SignedTransfer) {
    setState({ kind: 'posting', signed })
    try {
      const answer = await postTransfer(signed.rpc)
      if (answer.kind === 'accepted') {
        setState({ kind: 'sent', signed, accepted: answer.view })
      } else {
        setState({ kind: 'form', notice: REFUSED_MESSAGES[answer.status] })
      }
    } catch {
      // A network error or a server error: the server may have stored the transfer.
      setState({ kind: 'unknown', signed })
    }
  }

  async function send(intent: { to: Address; value: bigint }, quote: TransferQuote) {
    const affordable = checkAffordable({
      balance: balance ?? 0n,
      amount: intent.value,
      maxFee: quote.maxFee,
    })
    if (!affordable.ok) {
      setState({ kind: 'form', notice: affordable.message })
      return
    }
    setState({ kind: 'signing' })
    let signed: SignedTransfer
    try {
      signed = await signTransfer(wallet, intent, quote)
    } catch (error) {
      // A cancelled prompt sends nothing and shows nothing: the form is simply there again.
      setState({
        kind: 'form',
        notice: isPasskeyCancelled(error) ? undefined : PASSKEY_FAILED_MESSAGE,
      })
      return
    }
    await post(signed)
  }

  function sendAgain() {
    if (state.kind === 'unknown') void post(state.signed)
  }

  function startNewTransfer() {
    setState(FORM)
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    void queryClient.invalidateQueries({ queryKey: ['transfer-quote'] })
  }

  return {
    state,
    view,
    send,
    sendAgain,
    startNewTransfer,
    isFinal: isFinalStatus(view),
  }
}

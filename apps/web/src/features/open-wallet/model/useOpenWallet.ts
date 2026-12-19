import type { WalletRecord } from '@passkey-wallet/shared'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { isPasskeyCancelled } from '@/shared/lib/passkey/index.ts'
import { type OpenOutcome, openWallet } from './openWallet.ts'

const NO_WALLET_MESSAGE = 'This passkey has no wallet here'
const BAD_SIGNATURE_MESSAGE =
  'The passkey did not sign for this wallet, so the wallet was not opened.'
const CHECK_FAILED_MESSAGE = 'We could not check this passkey. Try again.'

const MESSAGE_FOR_REASON: Record<Extract<OpenOutcome, { opened: false }>['reason'], string> = {
  'no-wallet': NO_WALLET_MESSAGE,
  'bad-signature': BAD_SIGNATURE_MESSAGE,
}

// Runs "Open my wallet". The page reads whether the passkey prompt is open and which message to show.
export function useOpenWallet(onOpened: (wallet: WalletRecord) => void) {
  const [message, setMessage] = useState<string>()
  const mutation = useMutation({
    mutationFn: openWallet,
    onMutate: () => setMessage(undefined),
    onSuccess: (outcome) => {
      if (outcome.opened) onOpened(outcome.wallet)
      else setMessage(MESSAGE_FOR_REASON[outcome.reason])
    },
    // A visitor who closes the prompt simply sees the start again, with no error.
    onError: (error) => {
      if (!isPasskeyCancelled(error)) setMessage(CHECK_FAILED_MESSAGE)
    },
  })

  return { open: () => mutation.mutate(), isPending: mutation.isPending, message }
}

export type OpenWalletState = ReturnType<typeof useOpenWallet>

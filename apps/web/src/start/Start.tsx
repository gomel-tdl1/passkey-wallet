import type { WalletRecord } from '@passkey-wallet/shared'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { type OpenOutcome, openWallet } from '../open/openWallet.ts'
import { isPasskeyCancelled } from '../passkey/index.ts'
import { Alert } from '../ui/Alert.tsx'
import { Button } from '../ui/Button.tsx'
import { WaitingForPasskey } from '../ui/WaitingForPasskey.tsx'

const NO_WALLET_MESSAGE = 'This passkey has no wallet here'
const BAD_SIGNATURE_MESSAGE =
  'The passkey did not sign for this wallet, so the wallet was not opened.'
const CHECK_FAILED_MESSAGE = 'We could not check this passkey. Try again.'

const MESSAGE_FOR_REASON: Record<Extract<OpenOutcome, { opened: false }>['reason'], string> = {
  'no-wallet': NO_WALLET_MESSAGE,
  'bad-signature': BAD_SIGNATURE_MESSAGE,
}

type Props = { onCreate: () => void; onOpened: (wallet: WalletRecord) => void }

export function Start({ onCreate, onOpened }: Props) {
  const [message, setMessage] = useState<string>()
  const open = useMutation({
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

  return (
    <section>
      <h1 className="text-2xl font-semibold">Passkey wallet</h1>
      <p className="mt-2 text-stone-700">
        Make a Sepolia test wallet with Face ID, Touch ID or your device PIN. No password, and no
        seed phrase.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button onClick={onCreate} disabled={open.isPending}>
          Create a wallet
        </Button>
        <Button variant="secondary" onClick={() => open.mutate()} disabled={open.isPending}>
          Open my wallet
        </Button>
      </div>
      {open.isPending && <WaitingForPasskey />}
      {message && <Alert>{message}</Alert>}
    </section>
  )
}

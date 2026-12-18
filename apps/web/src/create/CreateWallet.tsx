import { useState } from 'react'
import type { NewWallet, WalletRecord } from '../api/wallets.ts'
import { createPasskey, isPasskeyCancelled, type NewPasskey } from '../passkey/index.ts'
import { SaveStatus } from './SaveStatus.tsx'
import { useSaveWallet } from './useSaveWallet.ts'
import { WarningStep } from './WarningStep.tsx'

const PASSKEY_FAILED_MESSAGE = 'The passkey could not be created. Try again.'

function toNewWallet(passkey: NewPasskey): NewWallet {
  return { passkeyId: passkey.id, publicKeyX: passkey.publicKeyX, publicKeyY: passkey.publicKeyY }
}

type Props = { onSaved: (wallet: WalletRecord) => void; onCancel: () => void }

// Creates a passkey after the warning, then saves its public key. "Try again" resends the same
// passkey, never a new one.
export function CreateWallet({ onSaved, onCancel }: Props) {
  const [passkey, setPasskey] = useState<NewPasskey>()
  const [prompting, setPrompting] = useState(false)
  const [promptError, setPromptError] = useState<string>()
  const save = useSaveWallet(onSaved)

  async function confirmWarning() {
    setPromptError(undefined)
    setPrompting(true)
    try {
      const created = await createPasskey()
      setPasskey(created)
      save.mutate(toNewWallet(created))
    } catch (error) {
      if (isPasskeyCancelled(error)) onCancel()
      else setPromptError(PASSKEY_FAILED_MESSAGE)
    } finally {
      setPrompting(false)
    }
  }

  if (!passkey) {
    return (
      <WarningStep
        prompting={prompting}
        promptError={promptError}
        onConfirm={confirmWarning}
        onCancel={onCancel}
      />
    )
  }
  return <SaveStatus save={save} onTryAgain={() => save.mutate(toNewWallet(passkey))} />
}

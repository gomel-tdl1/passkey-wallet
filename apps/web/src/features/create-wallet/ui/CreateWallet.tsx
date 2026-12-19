import type { NewWallet, WalletRecord } from '@passkey-wallet/shared'
import { useState } from 'react'
import { createPasskey, isPasskeyCancelled } from '@/shared/lib/passkey/index.ts'
import { useSaveWallet } from '../model/useSaveWallet.ts'
import { SaveStatus } from './SaveStatus.tsx'
import { WarningStep } from './WarningStep.tsx'

const PASSKEY_FAILED_MESSAGE = 'The passkey could not be created. Try again.'

export type CreateWalletProps = { onSaved: (wallet: WalletRecord) => void; onCancel: () => void }

// Creates a passkey after the warning, then saves its public key. "Try again" resends the same
// passkey, never a new one.
export function CreateWallet({ onSaved, onCancel }: CreateWalletProps) {
  const [passkey, setPasskey] = useState<NewWallet>()
  const [prompting, setPrompting] = useState(false)
  const [promptError, setPromptError] = useState<string>()
  const save = useSaveWallet(onSaved)

  async function confirmWarning() {
    setPromptError(undefined)
    setPrompting(true)
    try {
      const created = await createPasskey()
      setPasskey(created)
      save.mutate(created)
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
  return <SaveStatus save={save} onTryAgain={() => save.mutate(passkey)} onBack={onCancel} />
}

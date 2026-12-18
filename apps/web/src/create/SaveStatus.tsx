import type { WalletRecord } from '@passkey-wallet/shared'
import type { UseMutationResult } from '@tanstack/react-query'
import { ApiError, type NewWallet } from '../api/wallets.ts'
import { Alert } from '../ui/Alert.tsx'
import { Button } from '../ui/Button.tsx'

const CONFLICT_STATUS = 409
const CONFLICT_MESSAGE =
  'This passkey is already saved with a different key, so no wallet was created here.'
const SAVE_FAILED_MESSAGE = 'We could not save your wallet yet.'

type Props = {
  save: UseMutationResult<WalletRecord, Error, NewWallet>
  onTryAgain: () => void
  onBack: () => void
}

// Shows the save while it runs. The address is never shown here: only a saved wallet reaches the
// wallet view.
export function SaveStatus({ save, onTryAgain, onBack }: Props) {
  const conflict = save.error instanceof ApiError && save.error.status === CONFLICT_STATUS

  return (
    <section>
      <h1 className="text-2xl font-semibold">Create your wallet</h1>
      {save.isPending && <p className="mt-4 text-stone-700">Saving your wallet…</p>}
      {conflict && (
        <div>
          <Alert>{CONFLICT_MESSAGE}</Alert>
          <Button variant="text" onClick={onBack}>
            Back
          </Button>
        </div>
      )}
      {save.isError && !conflict && (
        <div>
          <Alert>{SAVE_FAILED_MESSAGE}</Alert>
          <Button variant="secondary" onClick={onTryAgain} className="mt-3">
            Try again
          </Button>
        </div>
      )}
    </section>
  )
}

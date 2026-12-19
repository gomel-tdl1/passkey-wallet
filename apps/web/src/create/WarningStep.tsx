import { Alert } from '../ui/Alert.tsx'
import { Button } from '../ui/Button.tsx'
import { WaitingForPasskey } from '../ui/WaitingForPasskey.tsx'

const WARNING = 'A lost passkey means a lost wallet. There is no recovery.'

type Props = {
  prompting: boolean
  promptError?: string
  onConfirm: () => void
  onCancel: () => void
}

// The warning comes before the passkey prompt. Nothing is created until the visitor confirms.
export function WarningStep({ prompting, promptError, onConfirm, onCancel }: Props) {
  return (
    <section>
      <h1 className="text-2xl font-semibold">Create your wallet</h1>
      <p role="note" className="mt-4 rounded bg-amber-50 p-3 text-amber-900">
        {WARNING}
      </p>
      <div className="mt-6 flex flex-col gap-3">
        <Button onClick={onConfirm} disabled={prompting}>
          I understand, create my passkey
        </Button>
        <Button variant="text" onClick={onCancel} disabled={prompting}>
          Not now
        </Button>
      </div>
      {prompting && <WaitingForPasskey />}
      {promptError && <Alert>{promptError}</Alert>}
    </section>
  )
}

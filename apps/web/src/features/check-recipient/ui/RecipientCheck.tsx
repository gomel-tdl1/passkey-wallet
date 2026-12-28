import { Button } from '@/shared/ui/index.ts'
import type { RecipientView } from '../model/recipientView.ts'
import { ScamWarning } from './ScamWarning.tsx'

type Props = {
  view: RecipientView
  understood: boolean
  onUnderstoodChange: (understood: boolean) => void
  onTryScammer: () => void
}

// What the page says about the recipient, under its field. Nothing is said for an address that is
// not reported: the page never says an address is safe.
export function RecipientCheck({ view, understood, onUnderstoodChange, onTryScammer }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <Button variant="text" className="self-start" onClick={onTryScammer}>
        Try a scammer address
      </Button>
      {view.kind === 'scam' && (
        <ScamWarning
          findings={view.findings}
          understood={understood}
          onUnderstoodChange={onUnderstoodChange}
        />
      )}
      {view.kind === 'unknown' && (
        <p className="text-stone-700">We couldn't fully check this address.</p>
      )}
    </div>
  )
}

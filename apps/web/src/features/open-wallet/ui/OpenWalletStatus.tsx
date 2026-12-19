import { Alert, WaitingForPasskey } from '@/shared/ui/index.ts'
import type { OpenWalletState } from '../model/useOpenWallet.ts'

// Shown below the buttons: the wait while the prompt is open, then the outcome message, if any.
export function OpenWalletStatus({ opening }: { opening: OpenWalletState }) {
  return (
    <>
      {opening.isPending && <WaitingForPasskey />}
      {opening.message && <Alert>{opening.message}</Alert>}
    </>
  )
}

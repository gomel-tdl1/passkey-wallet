import { Button } from '@/shared/ui/index.ts'
import type { OpenWalletState } from '../model/useOpenWallet.ts'

// Disabled while the passkey prompt is open, so a second prompt cannot start over the first.
export function OpenWalletButton({ opening }: { opening: OpenWalletState }) {
  return (
    <Button variant="secondary" onClick={opening.open} disabled={opening.isPending}>
      Open my wallet
    </Button>
  )
}

import type { NewWallet, WalletRecord } from '@passkey-wallet/shared'
import { useMutation } from '@tanstack/react-query'
import { saveWallet } from '@/entities/wallet/index.ts'
import { isTransientSaveError } from '@/shared/api/index.ts'

// The first try and three retries. Each retry waits twice as long as the one before: 200, 400, 800 ms.
const SAVE_RETRIES = 3
const SAVE_RETRY_BASE_DELAY_MS = 200
const BACKOFF_FACTOR = 2

// Saves the wallet and retries the failures that may pass, such as a server that is down.
export function useSaveWallet(onSaved: (wallet: WalletRecord) => void) {
  return useMutation({
    mutationFn: (wallet: NewWallet) => saveWallet(wallet),
    retry: (failureCount, error) => isTransientSaveError(error) && failureCount < SAVE_RETRIES,
    retryDelay: (failureCount) => SAVE_RETRY_BASE_DELAY_MS * BACKOFF_FACTOR ** failureCount,
    onSuccess: (wallet) => onSaved(wallet),
  })
}

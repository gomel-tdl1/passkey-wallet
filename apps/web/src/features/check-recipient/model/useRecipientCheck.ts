import { skipToken, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Address } from 'viem'
import { fetchScamCheck } from '@/entities/scam-check/index.ts'
import { type RecipientView, recipientViewOf } from './recipientView.ts'

export type RecipientCheckState = {
  // A valid address is being checked, and no answer or error has come yet.
  mustWait: boolean
  // The view is a scam warning that the visitor has not ticked.
  blocked: boolean
  view: RecipientView
  understood: boolean
  setUnderstood: (understood: boolean) => void
}

// Checks the recipient once it is a valid address. The tick is cleared whenever the address changes,
// including going away and coming back to the same address: it is not kept per address.
export function useRecipientCheck(address: Address | undefined): RecipientCheckState {
  const check = useQuery({
    queryKey: ['scam-check', address?.toLowerCase()],
    queryFn: address === undefined ? skipToken : () => fetchScamCheck(address),
    // A failed check must show as unknown at once, not after retries.
    retry: false,
  })
  const [understood, setUnderstood] = useState(false)
  const [checkedAddress, setCheckedAddress] = useState(address)
  if (checkedAddress !== address) {
    setCheckedAddress(address)
    setUnderstood(false)
  }

  const view = recipientViewOf(check)
  return {
    mustWait: address !== undefined && check.data === undefined && !check.isError,
    blocked: view.kind === 'scam' && !understood,
    view,
    understood,
    setUnderstood,
  }
}

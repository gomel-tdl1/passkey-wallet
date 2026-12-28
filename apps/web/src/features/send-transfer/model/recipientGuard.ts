import type { ReactNode } from 'react'
import type { Address } from 'viem'

// What the page can plug in to check the recipient before the passkey prompt (spec 003). The form
// gives it the recipient once it is a valid address, and a way to fill the recipient in.
export type RecipientGuardInput = {
  address: Address | undefined
  fillRecipient: (text: string) => void
}
export type RecipientGuard = { mustWait: boolean; blocked: boolean; panel: ReactNode }
export type UseRecipientGuard = (input: RecipientGuardInput) => RecipientGuard

const NO_RECIPIENT_GUARD: RecipientGuard = { mustWait: false, blocked: false, panel: null }

// Without a guard, Send works as before spec 003.
export function withoutRecipientGuard(): RecipientGuard {
  return NO_RECIPIENT_GUARD
}

import type { Address } from 'viem'
import { DEMO_RECIPIENT } from '../model/demoRecipient.ts'
import { useRecipientCheck } from '../model/useRecipientCheck.ts'
import { RecipientCheck } from './RecipientCheck.tsx'

// What the send form plugs in: whether Send must wait, whether it is blocked, and the panel under
// the recipient field.
export function useRecipientGuard({
  address,
  fillRecipient,
}: {
  address: Address | undefined
  fillRecipient: (text: string) => void
}) {
  const check = useRecipientCheck(address)
  const panel = (
    <RecipientCheck
      view={check.view}
      understood={check.understood}
      onUnderstoodChange={check.setUnderstood}
      onTryScammer={() => fillRecipient(DEMO_RECIPIENT)}
    />
  )
  return { mustWait: check.mustWait, blocked: check.blocked, panel }
}

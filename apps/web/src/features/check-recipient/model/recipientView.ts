import type { ScamCheck, ScamFinding } from '@/entities/scam-check/index.ts'

export type RecipientView =
  { kind: 'none' } | { kind: 'unknown' } | { kind: 'scam'; findings: ScamFinding[] }

function viewOfAnswer(answer: ScamCheck): RecipientView {
  if (answer.decision === 'scam') return { kind: 'scam', findings: answer.findings }
  if (answer.decision === 'unknown') return { kind: 'unknown' }
  return { kind: 'none' }
}

// An answer already in hand is shown even when a later refetch failed, so a failed refetch never
// hides a scam warning. With no answer, a failed check counts as unknown; a check still running
// shows nothing yet.
export function recipientViewOf(check: { data?: ScamCheck; isError: boolean }): RecipientView {
  if (check.data) return viewOfAnswer(check.data)
  return check.isError ? { kind: 'unknown' } : { kind: 'none' }
}

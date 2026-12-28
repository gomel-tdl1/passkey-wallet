import type { ScamFinding } from '@/entities/scam-check/index.ts'

type Props = {
  findings: ScamFinding[]
  understood: boolean
  onUnderstoodChange: (understood: boolean) => void
}

// Every reason the providers gave, with its sources. Send stays disabled until the box is ticked.
export function ScamWarning({ findings, understood, onUnderstoodChange }: Props) {
  return (
    <section
      aria-label="Scam warning"
      className="flex flex-col gap-3 rounded border border-red-300 bg-red-50 p-3 text-red-900"
    >
      <p className="font-medium">This address has been reported as a scam.</p>
      {findings.map((finding) => (
        <div key={finding.provider} className="flex flex-col gap-1">
          <p className="font-medium">{finding.provider}</p>
          <ul className="list-disc pl-5">
            {finding.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          <p className="text-sm">Sources: {finding.sources.join(', ')}</p>
        </div>
      ))}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={understood}
          onChange={(event) => onUnderstoodChange(event.target.checked)}
        />
        I understand the risk
      </label>
    </section>
  )
}

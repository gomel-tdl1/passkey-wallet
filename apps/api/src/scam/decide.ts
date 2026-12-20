import type { ProviderResult } from './provider.ts'

export type ScamDecision = 'scam' | 'unknown' | 'not_reported'
export type NamedProviderResult = { provider: string; result: ProviderResult }
export type Finding = { provider: string; reasons: string[]; sources: string[] }
export type ScamCheckOutcome = {
  decision: ScamDecision
  findings: Finding[]
  unavailable: string[]
}

// Pure: takes the provider answers and says what the page should show. No I/O.
export function decide(results: NamedProviderResult[]): ScamCheckOutcome {
  const findings = collectFindings(results)
  const unavailable = collectUnavailable(results)
  return { decision: decideFrom(results, findings, unavailable), findings, unavailable }
}

function collectFindings(results: NamedProviderResult[]): Finding[] {
  const findings: Finding[] = []
  for (const { provider, result } of results) {
    if (result.status === 'flagged') {
      findings.push({ provider, reasons: result.reasons, sources: result.sources })
    }
  }
  return findings
}

function collectUnavailable(results: NamedProviderResult[]): string[] {
  return results
    .filter(({ result }) => result.status === 'unavailable')
    .map(({ provider }) => provider)
}

function decideFrom(
  results: NamedProviderResult[],
  findings: Finding[],
  unavailable: string[],
): ScamDecision {
  if (findings.length > 0) return 'scam'
  // With no providers, nobody checked, so "not reported" would be a false claim.
  if (results.length === 0 || unavailable.length > 0) return 'unknown'
  return 'not_reported'
}

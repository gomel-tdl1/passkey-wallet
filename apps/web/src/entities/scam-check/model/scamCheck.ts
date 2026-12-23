import { ADDRESS_HEX_PATTERN } from '@passkey-wallet/shared'
import type { Address } from 'viem'
import { readField } from '@/shared/lib/json/index.ts'

export type ScamDecision = 'scam' | 'unknown' | 'not_reported'
export type ScamFinding = { provider: string; reasons: string[]; sources: string[] }
// What GET /scam-checks/:address answers (spec 003, item 3).
export type ScamCheck = {
  address: Address
  decision: ScamDecision
  findings: ScamFinding[]
  unavailable: string[]
}

const DECISIONS: readonly string[] = ['scam', 'unknown', 'not_reported']

function isDecision(value: unknown): value is ScamDecision {
  return typeof value === 'string' && DECISIONS.includes(value)
}

function isAddressText(value: unknown): value is Address {
  return typeof value === 'string' && ADDRESS_HEX_PATTERN.test(value)
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function parseFinding(value: unknown): ScamFinding | undefined {
  const provider = readField(value, 'provider')
  const reasons = readField(value, 'reasons')
  const sources = readField(value, 'sources')
  if (typeof provider !== 'string' || !isTextList(reasons) || !isTextList(sources)) return undefined
  return { provider, reasons, sources }
}

function parseFindings(value: unknown): ScamFinding[] | undefined {
  if (!Array.isArray(value)) return undefined
  const findings: ScamFinding[] = []
  for (const item of value) {
    const finding = parseFinding(item)
    if (!finding) return undefined
    findings.push(finding)
  }
  return findings
}

// Checks an answer from the API before the page uses it. Undefined when a field is malformed.
export function parseScamCheck(value: unknown): ScamCheck | undefined {
  const address = readField(value, 'address')
  const decision = readField(value, 'decision')
  const findings = parseFindings(readField(value, 'findings'))
  const unavailable = readField(value, 'unavailable')
  if (!isAddressText(address) || !isDecision(decision)) return undefined
  if (findings === undefined || !isTextList(unavailable)) return undefined
  return { address, decision, findings, unavailable }
}

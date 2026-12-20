import { Inject, Injectable } from '@nestjs/common'
import type { Address } from 'viem'
import { z } from 'zod'
import { CONFIG, type Config } from '../config.ts'
import { type ProviderResult, type ScamProvider, UNAVAILABLE } from './provider.ts'

// Plain reasons for the flags GoPlus sets. A flag missing here still shows up, as
// "Reported by GoPlus: {field}", so a new GoPlus field is never hidden.
export const GOPLUS_REASONS: Record<string, string> = {
  cybercrime: 'Reported for cybercrime',
  money_laundering: 'Reported for money laundering',
  financial_crime: 'Reported for financial crime',
  darkweb_transactions: 'Reported for dark web transactions',
  phishing_activities: 'Reported for phishing',
  fake_kyc: 'Reported for fake identity checks (KYC)',
  blacklist_doubt: 'Suspected of malicious activity',
  stealing_attack: 'Reported for stealing attacks',
  blackmail_activities: 'Reported for blackmail',
  sanctioned: 'On a sanctions list',
  malicious_mining_activities: 'Reported for malicious mining',
  mixer: 'Uses a coin mixer',
  fake_token: 'Reported for creating fake tokens',
  honeypot_related_address: 'Linked to honeypot tokens',
  gas_abuse: 'Reported for gas abuse',
  reinit: 'Deployed contracts that can be redeployed with different code',
  fake_standard_interface: 'Deployed contracts with a fake standard interface',
}

// GoPlus's code for a usable answer. Any other code means the answer cannot be used.
const GOPLUS_OK_CODE = 1
// GoPlus sends "1" for a set flag. The number 1 counts too, so a change in its format cannot hide
// a report as not_reported.
const FLAG_VALUES: ReadonlySet<unknown> = new Set(['1', 1])
const MALICIOUS_CONTRACTS_KEY = 'number_of_malicious_contracts_created'
const NO_MALICIOUS_CONTRACTS = 0
// Fields that describe the answer rather than report a reason, so they are never flags.
const NOT_FLAG_KEYS = new Set(['data_source', 'contract_address', MALICIOUS_CONTRACTS_KEY])
// Used when GoPlus names no source, so the visitor still sees who said it.
const GOPLUS_SOURCE = 'GoPlus'
const DIGITS_ONLY = /^\d+$/
const TRAILING_SLASHES = /\/+$/

const envelopeSchema = z.object({ code: z.number(), result: z.unknown() })

// GoPlus sends the count as a string such as "3", but a number is accepted too.
const resultSchema = z
  .object({
    data_source: z.string().optional(),
    [MALICIOUS_CONTRACTS_KEY]: z
      .union([z.string().regex(DIGITS_ONLY), z.number().int().nonnegative()])
      .optional(),
  })
  .catchall(z.unknown())

type GoPlusResult = z.infer<typeof resultSchema>

// Calls GoPlus for one address. It never throws: every failure is 'unavailable'.
@Injectable()
export class GoPlusProvider implements ScamProvider {
  readonly name = GOPLUS_SOURCE
  private readonly baseUrl: string

  constructor(@Inject(CONFIG) config: Config) {
    // Removed once here, so a "/" typed after the address cannot become "//" in the request.
    this.baseUrl = config.goplusUrl.replace(TRAILING_SLASHES, '')
  }

  // The service applies the 3-second timeout and aborts the signal when it is up,
  // so this call has no timeout of its own.
  async check(address: Address, signal: AbortSignal): Promise<ProviderResult> {
    const body = await this.fetchBody(address, signal)
    if (body === undefined) return UNAVAILABLE
    return answerToResult(body)
  }

  // Only the address goes in the path: no chain_id and no key (spec 003, "Calls I made").
  private async fetchBody(address: Address, signal: AbortSignal): Promise<unknown> {
    try {
      const response = await fetch(`${this.baseUrl}/api/v1/address_security/${address}`, { signal })
      if (!response.ok) return undefined
      return await response.json()
    } catch {
      // A network error, an aborted request (the timeout), or a body that is not JSON.
      return undefined
    }
  }
}

function answerToResult(body: unknown): ProviderResult {
  const envelope = envelopeSchema.safeParse(body)
  if (!envelope.success || envelope.data.code !== GOPLUS_OK_CODE) return UNAVAILABLE

  const result = resultSchema.safeParse(envelope.data.result)
  if (!result.success) return UNAVAILABLE
  return resultToProviderResult(result.data)
}

function resultToProviderResult(result: GoPlusResult): ProviderResult {
  const reasons = [...flagReasons(result), ...maliciousContractReasons(result)]
  if (reasons.length === 0) return { status: 'not_reported' }
  return { status: 'flagged', reasons, sources: sourcesOf(result.data_source) }
}

function flagReasons(result: GoPlusResult): string[] {
  return Object.keys(result)
    .filter((key) => !NOT_FLAG_KEYS.has(key) && FLAG_VALUES.has(result[key]))
    .map(reasonFor)
}

function reasonFor(key: string): string {
  // hasOwn, not a plain lookup: a field called "constructor" must not find Object's method.
  const reason = Object.hasOwn(GOPLUS_REASONS, key) ? GOPLUS_REASONS[key] : undefined
  return reason ?? `Reported by GoPlus: ${key}`
}

function maliciousContractReasons(result: GoPlusResult): string[] {
  const count = Number(result[MALICIOUS_CONTRACTS_KEY] ?? NO_MALICIOUS_CONTRACTS)
  return count > NO_MALICIOUS_CONTRACTS
    ? [`Reported for creating malicious contracts: ${count}`]
    : []
}

// GoPlus lists its sources as one comma-separated string, for example "SlowMist,BlockSec".
function sourcesOf(dataSource: string | undefined): string[] {
  const sources = (dataSource ?? '')
    .split(',')
    .map((source) => source.trim())
    .filter((source) => source !== '')
  return sources.length > 0 ? sources : [GOPLUS_SOURCE]
}

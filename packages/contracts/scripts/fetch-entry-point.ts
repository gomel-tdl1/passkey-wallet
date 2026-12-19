// Downloads the deployed code of EntryPoint v0.9 and its SenderCreator from Sepolia, so tests can
// run the real EntryPoint code offline. Run once with `node scripts/fetch-entry-point.ts`.
import { writeFileSync } from 'node:fs'
import { ENTRY_POINT_ADDRESS } from '@passkey-wallet/shared'
import { type Address, createPublicClient, http, size } from 'viem'

const RPC_URL = 'https://ethereum-sepolia-rpc.publicnode.com'
const ADDRESSES: Address[] = [
  ENTRY_POINT_ADDRESS,
  '0x0a630a99df908a81115a3022927be82f9299987e', // SenderCreator
]

const client = createPublicClient({ transport: http(RPC_URL) })
const fixture: Record<string, string> = {}

for (const address of ADDRESSES) {
  const code = await client.getCode({ address })
  if (code === undefined || code === '0x') {
    throw new Error(`No code found at ${address} on Sepolia`)
  }
  fixture[address] = code
  console.log(`${address}: ${size(code)} bytes`)
}

// Indent the fixture so that a new download shows as a readable diff.
const JSON_INDENT = 2

const output = new URL('../tests/fixtures/entry-point-v09.json', import.meta.url)
writeFileSync(output, `${JSON.stringify(fixture, null, JSON_INDENT)}\n`)
console.log(`Wrote ${output.pathname}`)

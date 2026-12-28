import { describe, expect, it } from 'vitest'
import { DemoListProvider } from '../../src/scam/demo-list.ts'
import { notAborted } from '../helpers/scam.ts'

const demoFlagged = {
  status: 'flagged',
  reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
  sources: ['Passkey Wallet demo list'],
}

describe('DemoListProvider', () => {
  it('flags the demo address in lower case', async () => {
    const result = await new DemoListProvider().check(
      '0x5ca1ab1e00000000000000000000000000000000',
      notAborted(),
    )

    expect(result).toEqual(demoFlagged)
  })

  it('flags the demo address in upper case', async () => {
    const result = await new DemoListProvider().check(
      '0x5CA1AB1E00000000000000000000000000000000',
      notAborted(),
    )

    expect(result).toEqual(demoFlagged)
  })

  it('flags the demo address in mixed case', async () => {
    const result = await new DemoListProvider().check(
      '0x5cA1aB1e00000000000000000000000000000000',
      notAborted(),
    )

    expect(result).toEqual(demoFlagged)
  })

  it('does not report any other address', async () => {
    const result = await new DemoListProvider().check(
      '0x1111111111111111111111111111111111111111',
      notAborted(),
    )

    expect(result).toEqual({ status: 'not_reported' })
  })

  it('is named Demo list', () => {
    expect(new DemoListProvider().name).toBe('Demo list')
  })
})

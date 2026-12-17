import { describe, expect, it } from 'vitest'
import { connectDatabase } from '../../src/db/client.ts'

describe('connectDatabase', () => {
  it('survives a lost idle connection instead of crashing the process', async () => {
    // No connection is opened until a query runs, so this address is never reached.
    const db = connectDatabase('postgres://user:fake@127.0.0.1:1/none')

    expect(() => db.$client.emit('error', new Error('connection lost'))).not.toThrow()

    await db.$client.end()
  })
})

import { describe, expect, it } from 'vitest'
import { coordinateToHex } from '../src/keys.ts'

describe('coordinateToHex', () => {
  it('writes a small coordinate as 32 bytes, with leading zeros', () => {
    expect(coordinateToHex(1n)).toBe(`0x${'00'.repeat(31)}01`)
  })

  it('writes a full 32-byte coordinate unchanged', () => {
    const full = (1n << 256n) - 1n

    expect(coordinateToHex(full)).toBe(`0x${'ff'.repeat(32)}`)
  })
})

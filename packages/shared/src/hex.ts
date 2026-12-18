// Sizes and bases of the hex values this package encodes. Not exported from index.ts.

// An ABI word: bytes32 values, uint256 values and P-256 coordinates all take 32 bytes.
export const BYTES32_SIZE = 32

// Hex text writes each byte as two base-16 characters after a '0x' prefix.
export const HEX_PREFIX = '0x'
export const HEX_CHARS_PER_BYTE = 2
export const HEX_RADIX = 16

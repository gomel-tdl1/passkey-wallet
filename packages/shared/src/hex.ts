// Sizes and bases of the hex values this package encodes. Only the two patterns at the end are
// exported from index.ts, for the API's schemas and the page's checks.

// An ABI word: bytes32 values, uint256 values and P-256 coordinates all take 32 bytes.
export const BYTES32_SIZE = 32

// Hex text writes each byte as two base-16 characters after a '0x' prefix.
export const HEX_PREFIX = '0x'
export const HEX_CHARS_PER_BYTE = 2
export const HEX_RADIX = 16

// An address is 20 bytes.
export const ADDRESS_BYTES = 20

// A hex string of exactly this many bytes, in either letter case.
function hexOfBytes(byteCount: number): RegExp {
  return new RegExp(`^${HEX_PREFIX}[0-9a-fA-F]{${byteCount * HEX_CHARS_PER_BYTE}}$`)
}

export const BYTES32_HEX_PATTERN = hexOfBytes(BYTES32_SIZE)
export const ADDRESS_HEX_PATTERN = hexOfBytes(ADDRESS_BYTES)

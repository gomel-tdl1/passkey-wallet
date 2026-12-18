export const JSON_RPC_VERSION = '2.0'

// Standard JSON-RPC 2.0 error codes.
export const INVALID_REQUEST = -32600
export const METHOD_NOT_FOUND = -32601
export const INVALID_PARAMS = -32602
export const INTERNAL_ERROR = -32603

// ERC-7769 bundler error codes for an operation that failed validation: -32500 (refused by the
// EntryPoint or the account) up to -32508, and -32521 (the call reverts during execution).
const FIRST_VALIDATION_ERROR = -32508
const LAST_VALIDATION_ERROR = -32500
const EXECUTION_REVERTED = -32521

// True when the bundler checked the operation and did not take it. Every other error code may mean
// the operation is in its pool.
export function isValidationRefusal(code: number): boolean {
  return (
    (code >= FIRST_VALIDATION_ERROR && code <= LAST_VALIDATION_ERROR) ||
    code === EXECUTION_REVERTED ||
    code === INVALID_PARAMS
  )
}

export const JSON_RPC_VERSION = '2.0'

// Standard JSON-RPC 2.0 error codes.
export const INVALID_REQUEST = -32600
export const METHOD_NOT_FOUND = -32601
export const INVALID_PARAMS = -32602
export const INTERNAL_ERROR = -32603

// ERC-7769 bundler error codes for an operation that failed validation. They run from -32508 up to
// -32500 (-32500 is a refusal by the EntryPoint or the account), and -32521 means the call reverts
// during execution.
const LOWEST_VALIDATION_ERROR = -32508
const HIGHEST_VALIDATION_ERROR = -32500
const EXECUTION_REVERTED = -32521

// True when the bundler checked the operation and did not take it. INVALID_PARAMS counts too:
// ERC-7769 uses it for an operation whose fields are invalid, which the bundler refuses before it
// enters the pool. Every other error code may mean the operation is in its pool.
export function isValidationRefusal(code: number): boolean {
  return (
    (code >= LOWEST_VALIDATION_ERROR && code <= HIGHEST_VALIDATION_ERROR) ||
    code === EXECUTION_REVERTED ||
    code === INVALID_PARAMS
  )
}

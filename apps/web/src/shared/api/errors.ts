// The server answered, but not with an answer the page can use: a wallet it cannot read, a bundler
// answer that is not JSON-RPC, a transfer status with a missing field, and so on.
export class UnexpectedAnswerError extends Error {
  constructor() {
    super('The server answered with something the page could not read')
    this.name = 'UnexpectedAnswerError'
  }
}

// The server answered with an error status. The status tells the page whether to try again.
export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The server answered with status ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

// Status codes from RFC 9110, section 15: the names and the classes the page checks for.
export const HTTP_BAD_REQUEST = 400 // section 15.5.1
export const HTTP_NOT_FOUND = 404 // section 15.5.5
export const HTTP_CONFLICT = 409 // section 15.5.10
export const HTTP_UNPROCESSABLE = 422 // section 15.5.21
const HTTP_SERVER_ERROR = 500 // the 5xx class, section 15.6

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === HTTP_NOT_FOUND
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === HTTP_CONFLICT
}

// A save that failed because the server or the network is down may succeed later. A refusal such
// as 409 will not, so the page does not retry it.
export function isTransientSaveError(error: unknown): boolean {
  if (error instanceof TypeError) return true
  return error instanceof ApiError && error.status >= HTTP_SERVER_ERROR
}

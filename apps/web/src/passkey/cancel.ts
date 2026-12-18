// The browser reports NotAllowedError when the visitor closes or declines the prompt. ox wraps
// that error in its own error, so the browser's error is the cause.
const NOT_ALLOWED = 'NotAllowedError'

export function isPasskeyCancelled(error: unknown): boolean {
  const browserError = error instanceof Error && error.cause !== undefined ? error.cause : error
  return browserError instanceof DOMException && browserError.name === NOT_ALLOWED
}

// Random bytes from the browser's secure generator, for user IDs and challenges.
export function randomBytes(byteCount: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(byteCount))
}

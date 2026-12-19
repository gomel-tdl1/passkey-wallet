// Passkeys need the WebAuthn API. Without it, the page offers no way to create a wallet.
export function isPasskeySupported(): boolean {
  return typeof window.PublicKeyCredential === 'function'
}

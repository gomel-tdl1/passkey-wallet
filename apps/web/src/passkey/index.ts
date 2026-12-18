// The only way the rest of the page reaches passkeys.
export { isPasskeyCancelled } from './cancel.ts'
export { createPasskey, type NewPasskey } from './create.ts'
export { type SignedChallenge, signChallenge, signOperation } from './sign.ts'
export { isPasskeySupported } from './support.ts'

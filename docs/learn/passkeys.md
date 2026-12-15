# Passkeys: a key you never see or type

## In one minute

A password is a secret that you share with a website. If the website is hacked or copied by a
scammer, your secret is gone.

A **passkey** works the other way round. Your device creates two linked keys:

- The **private key** stays inside your device or password manager. It can create signatures. No
  website ever receives it.
- The **public key** is given to the website. It can only check signatures.

Think of a wax seal. Only you have the stamp, but everyone can see what your seal looks like and
recognise it.

Some passkeys exist on one device only. Others, such as those in iCloud Keychain, are copied in
encrypted form to your other devices, so losing one phone does not mean losing the key.

Face ID is **not** the key. It only unlocks the key on your device, like a guard who lets you use the
stamp. Your face never leaves the phone.

| Term | Meaning |
|---|---|
| **WebAuthn** | The browser standard that websites use to work with passkeys |
| **Authenticator** | What holds the key: iCloud Keychain, Google Password Manager, a security key |
| **P-256** | The type of mathematical key that passkeys use. Also called secp256r1 |
| **secp256k1** | The type that normal Ethereum accounts use. Similar, but not compatible |
| **Challenge** | The data to be signed. For us, it identifies one exact transfer |
| **User verification** | Proof that the device checked Face ID, a fingerprint, or a PIN |

## Why we need it

Normal wallets give people a seed phrase: 12 or 24 words to write down and hide. People lose them,
photograph them, or type them into fake websites.

With a passkey there is nothing to write down and nothing to type, so there is nothing to give to a
scammer by mistake.

## Why this and not something else

| Option | Good | Bad | Decision |
|---|---|---|---|
| **Passkey** | No secret to write down; works with Face ID; tied to one website, so fake sites cannot use it | If it is lost, the wallet is lost, unless there is a backup; tied to one domain | **Chosen** |
| Seed phrase | Works in every wallet | Easy to lose or leak; hard for beginners | Not chosen |
| Email login with keys on our server | Very easy for users | We would hold everyone's keys. If we are hacked, all money is gone | Not chosen |
| Browser extension, such as MetaMask | Popular and proven | Visitors must install it, and it does not sign with Face ID keys | Not chosen |

## How it works

```mermaid
sequenceDiagram
  actor U as You
  participant P as Web page
  participant D as Your device
  participant W as Wallet contract
  Note over U,W: Once: create the wallet
  P->>D: Create a passkey
  D->>U: Face ID?
  D-->>P: Public key only
  P->>W: Remember this public key as the owner
  Note over U,W: Every transfer
  P->>D: Sign this challenge
  D->>U: Face ID?
  D-->>P: Signature
  P->>W: Transfer + signature
  W->>W: Does it match the owner's public key?
```

The device does not sign the challenge alone. It signs three things together:

1. **The challenge:** which transfer this is. Change one digit of the amount and the signature is
   wrong.
2. **The website's address:** so a signature made for a fake site is not made for ours.
3. **Flags:** whether you were present, and whether Face ID or a PIN was checked.

Our contract checks the challenge, the signature, and the Face ID flag. It does not check the website
address, because the browser and the device already enforce that.

## How we use it

| Part | Where | State |
|---|---|---|
| Checking signatures in the contract | OpenZeppelin's `SignerWebAuthn`, used by [AccountWebAuthn.sol](../../packages/contracts/contracts/AccountWebAuthn.sol) | Built and tested |
| A simulated passkey for tests | [passkey.ts](../../packages/contracts/tests/helpers/passkey.ts) | Built |
| Creating and using real passkeys | Web page | Not built yet, spec 002 |

Sepolia has a built-in function for checking P-256 signatures (EIP-7951). OpenZeppelin uses it when it
is there, and slower Solidity code when it is not.

The simulated passkey is worth reading. It shows everything a real device does when it signs, in about
60 lines. The key is random and disappears when the test ends.

## What can go wrong

Rows with a test name are built and tested. The others name the spec that will build them.

| Failure | What the user sees | What the system does | Proof |
|---|---|---|---|
| Someone signs with another passkey | "Not sent" | The contract refuses, error `AA24` | `rejects another passkey` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| The transfer is changed after signing | "Not sent" | The challenge no longer matches, error `AA24` | `rejects an operation changed after signing` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| A security key without a PIN is used | "Not sent" | The Face ID or PIN flag is missing, so the contract refuses | `rejects a signature without user verification` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| Someone tries to replace the passkey of an existing wallet | Nothing | A wallet can be set up only once, error `InvalidInitialization` | `does not let anyone initialize a wallet again` in [AccountFactory.test.ts](../../packages/contracts/tests/AccountFactory.test.ts) |
| The device creates a signature with a "high" `s` value | Nothing, once spec 002 is done | Each P-256 signature has two valid forms. OpenZeppelin accepts only the one with the low `s`, so the web page must convert it before sending | Spec 002 |
| Face ID fails or is cancelled | Nothing is sent; try again | No signature exists, so nothing can happen | Spec 002 |
| The device has no Face ID | Asks for a PIN, or offers a phone or security key | The device handles it | Spec 002 |
| The passkey is lost and was not synced | The wallet cannot be opened | **No recovery in this version.** We warn before creating a wallet | Known limit |
| Our website's domain changes | Old passkeys do not appear | Choose the domain once, before launch | Known limit |

## Try it yourself

Open [webauthn.io](https://webauthn.io), type any name, and choose **Register**, then
**Authenticate**. Notice that Face ID or your PIN is asked for both times, and that you never type a
secret. Afterwards you can delete the test passkey in your device's password settings.

## Check yourself

<details>
<summary>1. Our server is hacked and all public keys are stolen. Can the attacker send your ETH?</summary>

No. A public key can only check signatures. Creating one needs the private key, which we never had.
</details>

<details>
<summary>2. Is your face stored on the blockchain?</summary>

No. Face ID only unlocks the key on your device. The contract sees a public key and a signature.
</details>

<details>
<summary>3. A scammer copies our website to another address. Can they use your passkey there?</summary>

No. The browser offers a passkey only to the website it was created for.
</details>

<details>
<summary>4. Why must the transfer itself be part of what is signed?</summary>

Otherwise a signature would only say "I agree", without saying to what. Anyone could attach it to a
different recipient or amount.
</details>

## Learn more

- [WebAuthn guide, with pictures](https://webauthn.guide/)
- [passkeys.dev, for developers](https://passkeys.dev/)
- [WebAuthn, the standard itself](https://www.w3.org/TR/webauthn-3/)
- [EIP-7951: P-256 signatures on Ethereum](https://eips.ethereum.org/EIPS/eip-7951)

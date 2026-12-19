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
| Creating a passkey in the browser | [create.ts](../../apps/web/src/shared/lib/passkey/create.ts) | Built and tested |
| Signing with a passkey in the browser | [sign.ts](../../apps/web/src/shared/lib/passkey/sign.ts) | Built and tested. The send screen signs each transfer once with it, in [useSendTransfer.ts](../../apps/web/src/features/send-transfer/model/useSendTransfer.ts) |
| "Open my wallet" | [openWallet.ts](../../apps/web/src/features/open-wallet/model/openWallet.ts) | Built and tested |
| Turning the browser's signature into what the wallet reads | `encodeWebAuthnSignature` in [signature.ts](../../packages/shared/src/signature.ts) | Built and tested |

Sepolia has a built-in function for checking P-256 signatures (EIP-7951). OpenZeppelin uses it when it
is there, and slower Solidity code when it is not.

The simulated passkey is worth reading. It shows everything a real device does when it signs, in about
60 lines. The key is random and disappears when the test ends.

### In the browser

The page talks to passkeys through the browser's WebAuthn functions, using the ox library. There is no
Face ID library: the browser shows the system prompt, and the page only receives a public key or a
signature.

**Creating a passkey.** When you press Create, the page first warns you that a lost passkey means a
lost wallet. Only then does it ask the browser for a new passkey, with three settings:

| Setting | What it means | Why we need it |
|---|---|---|
| **Discoverable** (`residentKey: 'required'`) | The device remembers the passkey together with our site | "Open my wallet" can find your passkey without you typing anything, even on a new device where iCloud or Google has synced it |
| **User verification** (`userVerification: 'required'`) | The device must check Face ID, a fingerprint, or a PIN, not only a tap | Someone who picks up your unlocked laptop cannot sign. The wallet contract refuses signatures without this flag too |
| **A random user ID** | Each passkey gets 16 random bytes as its "user" | Passkeys of one site are stored per user ID. If two wallets shared an ID, for example one made from a name, the second passkey could replace the first on your device, and the first wallet would be lost |

The browser returns the passkey's ID and its public key. The page sends both to our API, which saves
them and calculates the wallet address. If the server cannot save, the page tries again with the same
passkey. It never creates a second one, and it shows the address only after the save worked.

**Opening your wallet again.** "Open my wallet" proves you still hold the passkey before showing
anything:

1. The page makes a fresh random challenge: 32 bytes, new every time.
2. The browser shows your passkeys for this site. You choose one and confirm with Face ID.
3. The page asks our API for the public key saved under that passkey's ID.
4. The page checks the signature against that public key and **its own** challenge, with the same rules
   the wallet contract uses. Only then does it open the wallet.

Why a fresh challenge? If the page reused one, a signature recorded once could open the wallet forever.
And it must check its own challenge, not the one written inside the signature, for the same reason.

**The "high s" conversion.** Every P-256 signature has two valid forms, with a "low" or a "high" `s`
value, and anyone can turn one into the other without the key. OpenZeppelin accepts only the low
form, so that each signature has exactly one valid form. Some devices produce the high form, so
`encodeWebAuthnSignature` converts it to low before the signature is sent. The signature stays valid,
because both forms prove the same thing.

**Testing with a virtual passkey.** Chrome can simulate a passkey device. Our browser test runs the real
page in Chrome with such a device: it creates a wallet, reloads, opens it again, and signs an operation
with the page's own code. Then the real EntryPoint, running on a local test chain, accepts that
signature and sends the ETH.

## What can go wrong

Rows with a test name are built and tested. The others name the spec that will build them.

| Failure | What the user sees | What the system does | Proof |
|---|---|---|---|
| Someone signs with another passkey | "Not sent" | The contract refuses, error `AA24` | `rejects another passkey` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| The transfer is changed after signing | "Not sent" | The challenge no longer matches, error `AA24` | `rejects an operation changed after signing` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| A security key without a PIN is used | "Not sent" | The Face ID or PIN flag is missing, so the contract refuses | `rejects a signature without user verification` in [signatures.test.ts](../../packages/contracts/tests/signatures.test.ts) |
| Someone tries to replace the passkey of an existing wallet | Nothing | A wallet can be set up only once, error `InvalidInitialization` | `does not let anyone initialize a wallet again` in [AccountFactory.test.ts](../../packages/contracts/tests/AccountFactory.test.ts) |
| The device creates a signature with a "high" `s` value | Nothing | `encodeWebAuthnSignature` converts it to the low form, which the wallet accepts | `a high s given as input is converted to low s and sends ETH` and `the EntryPoint rejects the same high s when it is not converted` in [shared.test.ts](../../packages/contracts/tests/shared.test.ts) |
| Face ID is cancelled while opening the wallet | Back to the start, no error | No signature exists, so nothing can happen | `goes back to the start, without an error, when the visitor cancels the passkey prompt` and `shows no error after the visitor cancels the passkey prompt, once the button is enabled again` in [OpenWallet.test.tsx](../../apps/web/tests/features/open-wallet/OpenWallet.test.tsx) |
| Someone else's passkey, or an old signature, is used to open a wallet | "The passkey did not sign for this wallet, so the wallet was not opened." | The page checks the signature against the saved key and its own fresh challenge, and does not open the wallet | `does not open the wallet when the signature is made by another key`, `does not open the wallet when the valid signature is over a different challenge` and `asks for a new random challenge each time the visitor opens the wallet` in [OpenWallet.test.tsx](../../apps/web/tests/features/open-wallet/OpenWallet.test.tsx) |
| The server cannot save a new wallet | The address stays hidden; the page retries, then offers "Try again" | The same passkey is sent again; no second passkey is created | `shows the address only after the server saved the wallet, retrying 503 responses` and `offers Try again when the server keeps failing, and then resends the same passkey` in [CreateWallet.test.tsx](../../apps/web/tests/features/create-wallet/CreateWallet.test.tsx) |
| Face ID is cancelled before a transfer is sent | Back to the form, no error; nothing is sent | Nothing is signed or posted | `does not open the passkey prompt when the visitor cancels it, and returns to the form with no error` in [SendTransfer.test.tsx](../../apps/web/tests/features/send-transfer/SendTransfer.test.tsx) |
| The wallet has too little ETH for the amount and the fee | "Not enough ETH", with the numbers, before Face ID | No passkey prompt opens, so nothing is signed | `explains that there is not enough ETH, with the numbers, and does not open the passkey prompt` in [SendTransfer.test.tsx](../../apps/web/tests/features/send-transfer/SendTransfer.test.tsx) |
| The network or the server fails after Face ID, while the transfer is sent | "We could not tell whether the transfer was sent." The page does not sign again | The page follows the transfer by its hash, and "Send again" posts the same signature. That is safe: the server answers with the stored transfer | `does not sign again after a network error on POST, and follows the transfer by its hash` and `sends the same signed operation again when the visitor asks, without a new passkey prompt` in [SendTransfer.test.tsx](../../apps/web/tests/features/send-transfer/SendTransfer.test.tsx) |
| The browser has no passkey support | A clear message; no Create button | No wallet can be created | `says the browser has no passkeys and offers no way to create or open a wallet` in [App.test.tsx](../../apps/web/tests/app/App.test.tsx) |
| A real browser's signature differs from our test helper's | Nothing | The browser test signs in Chrome with a virtual passkey, and the real EntryPoint accepts it | `a wallet created and opened in Chrome signs an operation that the local EntryPoint accepts` in [web-passkey.test.ts](../../packages/contracts/tests/web-passkey.test.ts) |
| The device has no Face ID | Asks for a PIN, or offers a phone or security key | The device handles it | Not tested; the manual run in Task 7 uses real Face ID |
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

<details>
<summary>5. Why does every passkey get a random user ID instead of, say, "Passkey wallet"?</summary>

Your device stores one passkey per site and user ID. With a shared ID, creating a second wallet could
replace the first wallet's passkey, and the first wallet could never be opened again.
</details>

<details>
<summary>6. "Open my wallet" makes a new random challenge every time. What would go wrong with a fixed one?</summary>

Anyone who saw one signature for that challenge could replay it and open your wallet view forever,
without your passkey.
</details>

## Learn more

- [WebAuthn guide, with pictures](https://webauthn.guide/)
- [passkeys.dev, for developers](https://passkeys.dev/)
- [WebAuthn, the standard itself](https://www.w3.org/TR/webauthn-3/)
- [EIP-7951: P-256 signatures on Ethereum](https://eips.ethereum.org/EIPS/eip-7951)

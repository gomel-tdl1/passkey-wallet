# 002 Passkey wallet: spec

Status: approved 2026-12-15. Bundler: Pimlico, confirmed by the user
Design: [system-design.md](../../system-design.md), sections 2, 3, 5, 6, 8, and 9

## Goal

On their own computer, a visitor creates a wallet with Face ID or Touch ID, funds it from a
faucet, sends Sepolia ETH, and sees the transfer on Etherscan. Later they open the same wallet
again with "Open my wallet".

## What we build

1. **`packages/shared`:** the Sepolia chain, the EntryPoint v0.9 address, the factory and
   implementation addresses from `packages/contracts/ignition/deployments/chain-11155111`, the
   ABIs, and the single module that builds operations. That module has a sponsor step for a
   later paymaster, switched off. It also turns a WebAuthn result into the signature the wallet
   expects, and converts a "high" `s` value to the low form that OpenZeppelin accepts.
2. **Database:** Postgres with Drizzle, started locally with Docker Compose. One table, `wallets`:
   passkey ID (primary key), public key x and y, wallet address (unique), created time. None of
   these can move funds.
3. **`apps/api`, NestJS:**

   | Endpoint | What it does |
   |---|---|
   | `POST /wallets` | Saves a new wallet. The API calculates the address itself with the factory's `predictAddress`. A saved passkey ID is never overwritten |
   | `GET /wallets/:passkeyId` | Returns the public key and address, so the page can open the wallet |
   | `POST /bundler` | Passes JSON-RPC calls to the bundler. Only the methods the page needs, only for our EntryPoint, and only for wallets we know |
   | `POST /transfers` | Checks a signed operation and sends it to the bundler. Refused if the wallet already has an open transfer |
   | `GET /transfers/:hash` | The status: `pending`, `succeeded` with an Etherscan link, or `failed` |

   Requests are checked with Zod. Every endpoint has a rate limit per IP address, stricter for
   creating wallets and sending.
4. **`apps/web`, React:** the visitor flow of section 2 of the design, steps 1, 2, 3, 5, and 7,
   for ETH only:
   - **Create:** a warning that a lost passkey means a lost wallet, then Face ID. The passkey is
     discoverable, requires user verification, and gets a random user ID. If the server cannot
     save the wallet, the page retries and hides the address until it is saved.
   - **Fund:** the address with a copy button, links to public faucets, and a balance that
     updates by itself. "Send" is disabled while the balance is empty.
   - **Send:** recipient, amount, and the network fee "paid by you". Not enough ETH is explained
     before Face ID. Then Face ID, then a simple status that shows only what really happened.
   - **Open my wallet:** Face ID, then the page checks the signature against the saved public
     key before it opens the wallet.
   - Unsupported browser: a clear message, and no wallet is created.
   - The page reads the balance, the nonce, and whether the wallet is deployed directly from a
     public Sepolia RPC, not through our API. The API still checks the nonce before sending.
5. **Learning page:** complete `passkeys.md` for the browser: creating and using a passkey,
   discoverable passkeys, user verification, the random user ID, and the `s` conversion.
6. **`pnpm check`** also type-checks and tests `packages/shared`, `apps/api`, and `apps/web`.

## Not included

- Scam check: spec 003.
- Temporal, the animated timeline, "Try again", "Cancel", and the failure switch: spec 004.
- A public domain and server: spec 005. This spec runs on `localhost`, where browsers allow
  passkeys without HTTPS.
- Tokens and NFTs on the page, a paymaster, and recovery of a lost passkey.

## Done when

- Unit tests cover the operation builder, the signature encoding, and the `s` conversion.
- API tests cover every endpoint, including refusals: an unknown wallet, a second open transfer,
  a bad signature, a bundler method or EntryPoint that is not allowed.
- A browser test with Chrome's virtual passkey creates a wallet, opens it again, and signs an
  operation. The local EntryPoint from spec 001's tests accepts that signature.
- The user does one manual run on Sepolia with real Face ID, and the transfer is visible on
  Etherscan.

## Known limits

- A stuck transfer cannot be retried or cancelled yet. The page says it is still waiting and
  links to Etherscan. The API refuses a second transfer while one is open, and the nonce
  prevents sending twice. Spec 004 adds retry and cancel.
- The public bundler endpoint needs no key but has unknown rate limits. A key comes in spec 005.
- A lost passkey means a lost wallet. The page warns before creating one.
- Passkeys belong to one domain. Wallets created on `localhost` will not open on the public
  domain in spec 005.

## Calls I made, please check

| Call | Reason |
|---|---|
| The page reaches the bundler only through the API | The design keeps the bundler key on the server, and the API can allow only our EntryPoint and wallets |
| The API sends the operation in this spec, and the worker takes over in spec 004 | No Temporal yet, but the "one open transfer" rule already protects against double sending |
| A browser test signs with Chrome's virtual passkey and checks the result against the local EntryPoint | Proves that a real browser signature, not only our test helper, passes the wallet's check |
| The page reads balance, nonce, and deployment from a public Sepolia RPC (added 2026-12-19, chosen by the user) | Each visitor's browser spends its own share of the public RPC's limits, like a wallet such as MetaMask does, so these reads never count against our API's per-IP limits. A wrong or stale read cannot send twice: the API rechecks the nonce and refuses |
| Postgres runs in Docker Compose already now | The server remembers wallets (design option B), and spec 005 reuses the same setup |

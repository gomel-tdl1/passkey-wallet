# 002 Passkey wallet: tasks

> Run with `claude --agent orchestrator`. The orchestrator stops after every task, explains it,
> and waits for the user.

**Goal:** Create, fund, open, and use a passkey wallet from the browser on `localhost`, and send
Sepolia ETH that is visible on Etherscan.

**Architecture:** `packages/shared` builds every operation and encodes its signature. `apps/api`
(NestJS) remembers wallets in Postgres and is the only way to the bundler. `apps/web` (React)
talks to the passkey and to the API. The contracts from spec 001 do not change.

**Tech stack:** TypeScript on Node 24, viem 2.58.13, ox 0.16.4, NestJS 12, Zod, Drizzle,
Postgres, React, Vite, TanStack Query, Tailwind CSS, Vitest, Playwright, Pimlico. Exact versions
are chosen in each brief from current documentation and pinned.

**Spec:** [spec.md](spec.md)

## Global constraints

- Sepolia only: chain ID 11155111. EntryPoint v0.9 `0x433709009B8330FDa32311DF1C2AFA402eD8D009`.
- Factory `0x9C23391242FAe760c602e6E179454d5A50e7275A` and implementation
  `0x69511c00a52CE7c8A3fE2593f3882adBFAA07d99`, read from the spec 001 deployment folder, never
  typed by hand in more than one place.
- Bundler: `https://public.pimlico.io/v2/11155111/rpc`, as a setting of the API only. The page
  never calls the bundler directly.
- The server never holds a key that can move funds. Tests use random keys created in memory.
- Passkeys: discoverable, user verification required, random user ID.
- Each test file runs exactly once in `pnpm check`. Tests that need a database use an in-memory
  Postgres, so CI needs no server.
- New settings are documented in `env.example` with fake values. Agents never read `.env` files.

## Learning pages

| Page in `docs/learn/` | Started before | Completed in |
|---|---|---|
| `passkeys.md` | Spec 001 | Tasks 5 and 6: the browser part |
| `erc-4337.md` | Spec 001 | Task 4: the bundler and the "one open transfer" rule |

## Review focus

Each has a test in the task shown.

- A WebAuthn signature with a high `s` value (Task 1).
- The same passkey ID saved twice with a different public key (Task 3).
- A bundler call for another EntryPoint, another sender, or a method that is not allowed (Task 4).
- A second transfer while one is open, and the same signed operation posted twice (Task 4).
- A signature made by a real browser passkey, not by our test helper (Task 5).

---

### Task 1: Shared package

**Branch:** `task/002-1-shared`

- [x] **Done 2026-12-17:** merged in pull request #8.

- Create `packages/shared`: chain and addresses (read from the deployment folder), ABIs, and
  `buildOperation` with a sponsor step that is switched off.
- `encodeWebAuthnSignature(result)`: turns a WebAuthn result into the wallet's signature
  format, and converts a high `s` to low.
- Tests: an operation built here gets the same hash as viem's `getUserOperationHash`; a signature
  encoded here passes the local EntryPoint from spec 001's tests, also with a high `s` given as
  input; the sponsor step is off.

### Task 2: Database

**Branch:** `task/002-2-database`

- [x] **Done 2026-12-17:** merged in pull request #9.

- Docker Compose with Postgres for local use, Drizzle schema for `wallets`, and a migration.
- Tests with an in-memory Postgres: save and read a wallet; a second save with the same passkey ID
  does not overwrite it; the address is unique.

### Task 3: API: wallets

**Branch:** `task/002-3-api-wallets`

- [x] **Done 2026-12-17:** merged in pull request #10.

- NestJS app with Zod validation and per-IP rate limits.
- `POST /wallets`: calculates the address with the factory's `predictAddress`, saves the wallet,
  never overwrites a passkey ID. `GET /wallets/:passkeyId`.
- Tests: valid save; invalid public key; same passkey ID with another key refused; unknown passkey
  ID; rate limit reached. The chain is replaced by a fake in tests.

### Task 4: API: bundler and transfers

**Branch:** `task/002-4-api-transfers`

- [x] **Done 2026-12-18:** merged in pull request #11, which includes the refactor from pull
  request #12.

- `POST /bundler`: only the methods the page needs, only our EntryPoint, only known wallets.
- `POST /transfers`: the sender is known; the operation is one plain ETH transfer; the nonce is
  current; the passkey signature is valid; no other open transfer. Then send to the bundler.
- `GET /transfers/:hash`: `pending`, `succeeded` with an Etherscan link, or `failed`.
- Tests with a fake bundler for every rule above, including the same operation posted twice.

### Task 5: Web: create and open

**Branch:** `task/002-5-web-create-open`

- [x] **Done 2026-12-19:** merged in pull request #14.

- React app: Create (warning, then passkey), Open my wallet (passkey, then signature check against
  the saved public key), unsupported browser message, retry while the server cannot save.
- Browser test with Chrome's virtual passkey: create, open, and sign an operation. The local
  EntryPoint accepts that signature. CI installs the browser.

### Task 5b: Web: Feature-Sliced layout

**Branch:** `task/002-5b-web-fsd`

- [x] **Done 2026-12-19:** merged in pull request #15.

Added 2026-12-19 at the user's request: the folder names should say what a folder holds, and the
layout should scale as the web app grows.

- Move `apps/web/src` to [Feature-Sliced Design](https://fsd.how/docs/get-started/overview/):
  - `app/`: entry point, providers, the screen switch in `routes/`, styles.
  - `pages/`: `start`, `create-wallet`, `wallet`.
  - `features/`: `create-wallet` and `open-wallet`. Hooks go in `model/`, including the open
    mutation now inside the start screen.
  - `entities/wallet`: the wallet API calls.
  - `shared/`: `api` (HTTP errors and status checks), `lib/passkey`, `ui`.
- Each slice has the standard segments (`ui`, `model`, `api`, `lib`) and an `index.ts`. Layers
  import only from the layers below. Imports use an `@/` alias.
- Steiger, the FSD linter, runs in `pnpm check`. A harness test fails when `apps/web/src` holds a
  folder that is not a layer.
- `apps/web/tests` mirrors the new folders. No behaviour change: every existing test keeps its
  name and assertions. Links in `docs/learn/passkeys.md` point to the new paths.

### Task 6: Web: fund and send

**Branch:** `task/002-6-web-send`

- [x] **Done 2026-12-19:** merged in pull request #16.

- Built in the Feature-Sliced layout from Task 5b: the features `fund-wallet` and `send-transfer`,
  with balance and transfer calls in `entities/`.
- Chain reads (balance, nonce from the EntryPoint, whether the wallet has code) go from the page
  straight to a public Sepolia RPC: `VITE_SEPOLIA_RPC_URL`, documented in `env.example`, with
  viem's Sepolia default when it is not set. Vite puts this value into the page, so it must never
  hold a paid key. Fees and gas come from `POST /bundler`; sending is `POST /transfers` only.
- Fund: address, copy button, faucet links, balance that updates by itself, "Send" disabled while
  empty.
- Send: recipient, amount, fee "paid by you", not enough ETH explained before the passkey prompt,
  then a status that shows only what really happened.
- Tests: the form's checks, and the page against a fake API.

### Task 7: First real transfer

**Branch:** `task/002-7-sepolia-run`

- [x] **Done 2026-12-19:** merged in pull request #17. First real transfer: [0xaddd15c9…8474](https://sepolia.etherscan.io/tx/0xaddd15c953e638fa6df39f4c9f40f8a5cd536447408bd0acd57da5fc3a008474).

- A README with the steps to run everything locally. The user creates a wallet with real Face ID,
  funds it, and sends a transfer on Sepolia. The orchestrator checks it on Etherscan and records
  the transaction in the README.

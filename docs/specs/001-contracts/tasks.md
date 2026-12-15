# 001 Contracts: tasks

> Run with `claude --agent orchestrator`. The orchestrator stops after every task, explains it,
> and waits for the user.

**Goal:** A tested passkey wallet for ETH, tokens, and NFTs, deployed to Sepolia.

**Architecture:** `packages/contracts` is a Hardhat project. `PasskeyWallet` inherits
OpenZeppelin's account and overrides `execute` to count ETH. Signature tests go through the real
EntryPoint code; limit tests call the wallet as the EntryPoint, which is faster.

**Tech stack:** Hardhat 3.25.0, `@nomicfoundation/hardhat-toolbox-viem` 5.0.7, viem 2.58.13,
ox 0.16.4, `@openzeppelin/contracts` 5.6.1, Solidity 0.8.34

**Spec:** [spec.md](spec.md)

## Global constraints

- Solidity 0.8.34, optimizer on with 200 runs, EVM target `osaka`. Exact dependency versions.
- Tests are TypeScript in `packages/contracts/tests/`, run by Hardhat with `node:test`.
- The local test network uses chain ID 11155111, like Sepolia.
- EntryPoint v0.9: `0x433709009B8330FDa32311DF1C2AFA402eD8D009`.
- Never change `validateUserOp` or anything that checks signatures.
- No agent creates, asks for, or reads a private key or keystore password. Keys in tests are
  random.

## Learning pages

| Page in `docs/learn/` | Started before | Completed in |
|---|---|---|
| `erc-4337.md` | Already started | Task 2: our files and links to tests |
| `passkeys.md` | Task 2 | Task 2 for signatures; the browser part in spec 002 |

## Review focus

Each has a test in the task shown.

- The same signed operation is submitted twice (Task 2).
- A token or NFT transfer signed by another passkey (Task 5).

---

### Task 1: Harness leftovers

**Branch:** `task/001-1-harness-leftovers`

**Files**
- Change: `.gitignore`, `.claude/settings.json`, `.claude/agents/orchestrator.md`,
  `.claude/agents/editor.md`, `CLAUDE.md`, `docs/system-design.md`
- Test: `tests/harness/agents.test.ts`, `tests/harness/gitignore.test.ts`

- [x] **1. Red**

| Test name | Expected |
|---|---|
| `env files are blocked` (replaces the current env test) | `permissions.deny` equals `["Read(**/.env)", "Read(**/.env.*)", "Edit(**/.env)", "Edit(**/.env.*)"]` |
| `<agent> has a description that is safe in YAML` | For each agent, an unquoted `description` does not contain `: ` or ` #` |
| `git ignores real env files but not the example` | `git check-ignore` matches `.env`, `.env.local`, `.env.production`, `apps/api/.env.development.local`, and does not match `env.example`, `apps/api/env.example` |

The YAML test passes at once. Prove it by adding `: ` to a description, and say so in the report.

Example files are named `env.example`, without the leading dot, because `Read(**/.env.*)` would
block `.env.example` too.

- [x] **2. Green**

`.gitignore`: replace the two env lines with `.env` and `.env.*`. Update `.claude/settings.json`.
In `CLAUDE.md`, replace `.env.example` with `env.example`. In section 9 of the system design, say
that the deployment key lives in Hardhat's encrypted keystore.

- [x] **3. Agent instructions** (no tests; checked by the reviewers)

| File | Change |
|---|---|
| `orchestrator.md`, step 4 of "Before you start" | If the spec branch exists only locally, push it. Create it from `origin/master` only if it exists in neither place |
| `orchestrator.md`, step 5 | Before starting a task, run `gh pr list --state all --head task/NNN-T-name`. An open pull request means: continue from it. A merged one means: record it, then take the next task |
| `editor.md`, "Fixing findings" | Run `pnpm format` before committing a regression test |

---

### Task 2: Wallet, factory, and signatures

**Branch:** `task/001-2-wallet`

**Files**
- Create in `packages/contracts/`: `package.json`, `tsconfig.json`, `hardhat.config.ts`,
  `contracts/AccountWebAuthn.sol`, `contracts/AccountFactory.sol`, `contracts/PasskeyWallet.sol`,
  `scripts/fetch-entry-point.ts`
- Create for tests: `tests/fixtures/entry-point-v09.json`, `tests/helpers/passkey.ts`,
  `tests/helpers/setup.ts`
- Test: `tests/AccountFactory.test.ts`, `tests/signatures.test.ts`
- Change: root `package.json`, `pnpm-workspace.yaml`, `.gitignore`

**Produces**

```ts
// tests/helpers/passkey.ts
createPasskey(): { x: Hex; y: Hex; sign(challenge: Hex, options?: { userVerified?: boolean }): Hex }
// sign returns the ABI-encoded WebAuthnAuth: r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON

// tests/helpers/setup.ts
setup(): Promise<{ viem; networkHelpers; publicClient; bundler; implementation; factory }>
createWallet(context, passkey, options: { funded: bigint; deployed: boolean }): Promise<{ address: Address; initData: Hex }>
encodeExecute(calls: { to: Address; value: bigint; data?: Hex }[]): Hex
buildOperation(context, wallet, fields: { nonce: bigint; callData: Hex; deploy?: boolean; feeMultiplier?: bigint }): UserOperation
signOperation(passkey, operation, options?): UserOperation
submit(context, operation): Promise<{ success: boolean }>   // calls handleOps, reads UserOperationEvent
```

- [x] **1. Configuration**

- `hardhat.config.ts`: the toolbox plugin; compiler settings from the constraints; test path
  `./tests`; network `local` (`edr-simulated`, `l1`, chain ID 11155111); network `sepolia`
  (`http`, `l1`) with `configVariable('SEPOLIA_RPC_URL')` and
  `configVariable('SEPOLIA_PRIVATE_KEY')`.
- Package scripts: `build` = `hardhat build`; `typecheck` = `hardhat build && tsc --noEmit`;
  `test` = `hardhat test nodejs`.
- Root scripts: `typecheck` = `tsc --noEmit && pnpm -r typecheck`;
  `test` = `vitest run && pnpm -r test`.
- `pnpm-workspace.yaml`: add `allowBuilds` with `esbuild: false`. Without it, `pnpm install` fails.
- `.gitignore`: `artifacts/`, `cache/`.
- `fetch-entry-point.ts` reads the code of the EntryPoint and of its SenderCreator,
  `0x0a630a99df908a81115a3022927be82f9299987e`, from a public Sepolia RPC and writes the fixture
  as `{ [address]: code }`. `setup` loads it with `networkHelpers.setCode`. Run it once and
  commit the file, so tests work offline.

Commit: `chore: add contracts package`

- [x] **2. Red**

`AccountFactory.test.ts`:

| Test name | Expected |
|---|---|
| `deploys the wallet at the predicted address` | `predictAddress(initData)` has code after `cloneAndInitialize(initData)`, and `signer()` returns the passkey's x and y |
| `gives different passkeys different addresses` | two passkeys, two addresses |
| `returns the same wallet when called twice` | second call succeeds; address and `signer()` unchanged |
| `does not let anyone initialize a wallet again` | `initializeWebAuthn` reverts with `InvalidInitialization` |
| `refuses an invalid public key` | `cloneAndInitialize` with x = 1, y = 2 reverts with `SignerP256InvalidPublicKey`; the predicted address has no code |
| `locks the shared implementation` | `initializeWebAuthn` on the implementation reverts with `InvalidInitialization` |

`signatures.test.ts`, all through `handleOps`. Wallets start with 1 ETH:

| Test name | Action | Expected |
|---|---|---|
| `first operation deploys the wallet and sends ETH` | not deployed, nonce 0, send 0.004 ETH | `success` true; wallet has code; recipient has 0.004 ETH |
| `rejects another passkey` | signed by a second passkey | `FailedOp` with `AA24 signature error` |
| `rejects an operation changed after signing` | recipient replaced after signing | `AA24 signature error` |
| `rejects a signature without user verification` | `userVerified: false` | `AA24 signature error` |
| `rejects the same operation sent twice` | submit, then submit again | second: `AA25 invalid account nonce`; recipient paid once |
| `sends once when a transfer is tried again with a higher fee` | two signed attempts, same nonce and call data, second with double fees; submit second, then first | first is refused with `AA25 invalid account nonce`; recipient paid once |
| `cancellation stops the original transfer` | same nonce, empty call data, double fees; submit it, then the original | cancellation succeeds; original refused with `AA25 invalid account nonce`; recipient has 0 |
| `rejects the higher fee attempt when the original already went through` | same two attempts; submit the original first | second: `AA25 invalid account nonce`; recipient paid once |
| `rejects a cancellation that comes too late` | submit the original, then the cancellation | cancellation: `AA25 invalid account nonce`; recipient paid once |
| `does not let others execute` | a stranger calls `execute` directly | `AccountUnauthorized` |

Expected: FAIL, because the contracts do not exist.

- [x] **3. Green**

Copy the two OpenZeppelin files from the tutorial linked in the system design. `PasskeyWallet`
is `AccountWebAuthn` with a constructor that calls `_disableInitializers()`; nothing else yet.

Run `pnpm check`. Expected: root tests and 16 contract tests pass.

---

### Tasks 3 and 4: removed

The daily limit (Task 3) and changing it (Task 4) were removed by the user on 2026-12-15. Task 3 was
built and reviewed as pull request 4, which was closed without merging. Its branch
`task/001-3-daily-limit` is kept for reference. Nothing from it is in this spec.

---

### Task 5: Tokens and NFTs

**Branch:** `task/001-5-tokens`

The wallet already holds and moves tokens: `execute` can call any contract, and
`AccountWebAuthn` includes OpenZeppelin's `ERC721Holder` and `ERC1155Holder`. This task proves
it. The wallet contracts do not change.

**Files**
- Create: simple test tokens built from OpenZeppelin's `ERC20`, `ERC721`, and `ERC1155`, used only
  by tests and never deployed. The brief gives their exact place.
- Test: `packages/contracts/tests/tokens.test.ts`

- [x] **1. Tests**

Sending is done with an operation signed by the passkey, through `handleOps`.

| Test name | Expected |
|---|---|
| `receives ERC-20 tokens` | the wallet's balance increases |
| `sends ERC-20 tokens` | the recipient gets them |
| `receives an ERC-721 NFT through safeTransferFrom` | the wallet owns it |
| `sends an ERC-721 NFT` | the recipient owns it |
| `receives ERC-1155 tokens, one type and a batch` | the balances increase |
| `sends ERC-1155 tokens` | the recipient gets them |
| `rejects tokens sent with another passkey` | `AA24 signature error`; nothing moves |

Because the contracts already support this, these tests pass at once. To show that each can fail,
the editor breaks it on purpose once and reports the failure.

---

### Task 6: Deploy to Sepolia

**Branch:** `task/001-6-deploy`

**Files**
- Create: `packages/contracts/ignition/modules/PasskeyWallet.ts`, `packages/contracts/README.md`
- Create by deploying: `packages/contracts/ignition/deployments/chain-11155111/`
- Test: `packages/contracts/tests/deployment.test.ts`

- [x] **1. Red:** `the module deploys a working factory`: deploy the module on `local`, create a
  wallet through the factory, and check that its `signer()` returns the passkey's x and y.

- [x] **2. Green:** the module deploys `PasskeyWallet`, then `AccountFactory` with its address, and
  returns `{ implementation, factory }`.

- [x] **3. README:** the steps below, for the user. Agents do not run them.

1. Create a new account used only for this, and send it a little Sepolia ETH from a faucet.
2. In `packages/contracts`, run `pnpm hardhat keystore set SEPOLIA_RPC_URL`, then
   `pnpm hardhat keystore set SEPOLIA_PRIVATE_KEY`. Hardhat asks for the values and a password.
3. `pnpm hardhat ignition deploy ignition/modules/PasskeyWallet.ts --network sepolia`
4. For each address, run `pnpm hardhat verify sourcify --network sepolia ADDRESS`. For the
   factory, add the implementation address at the end.

- [x] **4. After the user deploys:** check that both addresses have code on Sepolia, and that
  `predictAddress` on the factory works. Commit the deployment folder and list the
  addresses with explorer links in the README. Confirm that no private key or RPC URL is in the
  commit.

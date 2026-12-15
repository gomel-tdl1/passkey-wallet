# Passkey Wallet: system design

Status: approved 2026-12-14
Date: 2026-12-14

## 1. Purpose

A public demo wallet on the Sepolia test network. Anyone with the link can create a wallet
with Face ID or Touch ID, add free test ETH, and send it to any address.

It is a practice project, run like a real one, for learning ERC-4337 with passkeys,
Temporal, and post-quantum signatures. It succeeds when a visitor can complete the whole
flow without help, and its owner can explain how every part works.

**Goals**

1. Send native currency (Sepolia ETH) confirmed with a passkey.
2. Enforce a daily spending limit in a contract that extends OpenZeppelin's account.
3. Warn the user before they send to a reported scam address.
4. Deliver each transfer reliably with Temporal, and show every step, including retries.
5. Host the demo publicly on one server.
6. Compare ECDSA with ML-DSA in a separate script with notes.

**Not in this version:** mainnet, daily limits for tokens and NFTs, showing tokens on the page, paymaster, "Speed up" button, backup
passkey or recovery, session keys, Nitro Enclaves, Step Functions, MPC.

**What would make it a failure:** a retry sends money twice, the page calls an address
"safe", or a visitor loses a wallet because of our bug.

## 2. Visitor flow

| Step | What the visitor sees | If something goes wrong |
|---|---|---|
| 1. Create | A warning that a lost passkey means a lost wallet, then "Create wallet", then Face ID, then their address | Prompt cancelled: nothing is created. Server cannot save the wallet: the page retries and hides the address until it is saved |
| 2. Fund | Address with a copy button, links to public faucets, and a note that faucets have their own rules. The balance updates by itself | "Send" stays disabled while the balance is empty |
| 3. Fill in | Recipient, amount, today's limit, network fee "paid by you" | Over the limit or not enough ETH: explained before Face ID |
| 4. Check | Nothing if the address is not reported; otherwise a warning with the reason and source | The visitor can tick "I understand the risk" and continue |
| 5. Confirm | Face ID prompt | Cancelled: nothing is sent |
| 6. Follow | Animated live timeline with each step and retry. The page can be closed | See section 6 |
| 7. Return | "Open my wallet", then Face ID | Lost passkey: the wallet cannot be recovered |

An optional "Simulate a network failure" switch sits next to "Send" (section 6).

## 3. Components

```mermaid
flowchart LR
  subgraph Visitor
    W[Web page] --- P[Passkey]
  end
  subgraph Server["Server (Docker Compose)"]
    C["Caddy (HTTPS, page files)"] --> A[API]
    A --> D[(Postgres)]
    A --> T[Temporal]
    K[Worker] <--> T
    K --> D
    T --> D
  end
  W --> C
  A --> G[Scam providers]
  A -->|estimates| B["Bundler"]
  K -->|submit, receipts| B
  B --> E[EntryPoint v0.9]
  E --> S[PasskeyWallet]
```

| Part | Responsibility |
|---|---|
| `apps/web` | Passkeys, forms, building and signing operations, timeline |
| `apps/api` | Wallet lookup, scam check, input checks, rate limits, starting workflows, passing allowed estimate calls to the bundler |
| `apps/worker` | Temporal workflow and activities |
| `packages/contracts` | `PasskeyWallet`, OpenZeppelin files, factory, tests, deployment |
| `packages/shared` | Addresses, ABIs, types, and the single module that builds operations |
| `labs/post-quantum` | ECDSA and ML-DSA script and notes; not connected to the wallet |

The API and worker are separate processes, so either can restart alone. Our server never
holds a key that controls money.

## 4. Contracts

```
OpenZeppelin library:   Account, SignerWebAuthn, ERC7821, ERC7739
        ↑ combined by
AccountWebAuthn         copied from OpenZeppelin's tutorial
        ↑ inherited by
PasskeyWallet           our code: the daily limit
```

`AccountFactory`, also from the [tutorial](https://docs.openzeppelin.com/contracts/5.x/learn/webauthn-smart-accounts),
creates wallets at addresses that are known in advance. A wallet is deployed by its first
operation. Signature checking is never changed by us. Contracts are not upgradeable.

### Daily limit

- The default is 0.01 ETH per day. The day resets at 00:00 UTC.
- The limit counts ETH sent by the wallet. Network fees do not count.
- Lowering the limit is instant and cancels any pending increase.
- Raising it takes effect after 24 hours. It can be cancelled during that time. A new
  request restarts the 24 hours.
- Only the wallet's owner can change it, through a signed operation.
- All transfers in one operation are added together before the check.

**Notes for the builder**

- Enforce the limit by overriding `execute`, not in `validateUserOp`: ERC-4337 restricts
  reading the block time during validation.
- Wallets are clones, so default values set in field declarations do not reach them. Use a
  constant default until the owner sets a limit.
- Lock the shared implementation contract against initialization.

**Known limits of this protection**

- Someone with the passkey could still drain ETH through very high network fees, which the
  limit does not cover.
- It covers ETH only. The wallet can receive and send tokens and NFTs, but they are not limited.
- Around midnight UTC, two days' limits can be spent close together.

## 5. Passkeys and wallet lookup

The browser's WebAuthn API shows the system prompt; there is no Face ID SDK. We receive a
public key and signatures, never biometrics or the private key.

| Situation | Result |
|---|---|
| Face ID, Touch ID, or Windows Hello | Normal prompt |
| No biometrics | The system asks for the device PIN or password |
| Computer cannot store passkeys | Phone through a QR code, or a security key with a PIN |
| No WebAuthn support | A clear message; no wallet is created |

The public key is given only at creation, so Postgres stores the passkey ID, public key, and
wallet address. None of these can move funds.

- The API calculates the wallet address itself. A saved passkey ID is never overwritten.
- On return, the page checks the Face ID signature against the stored public key before
  opening the wallet.
- Passkeys must be discoverable, so that "Open my wallet" works on a new device.
- **Each passkey needs a random user ID.** The library's default is a hash of the name, so
  two wallets with the same name could replace each other's passkey.
- Passkeys belong to one domain. Changing the production domain would lock visitors out.

## 6. Sending a transfer

```mermaid
sequenceDiagram
  actor U as Visitor
  participant W as Page
  participant A as API
  participant T as Temporal + worker
  participant B as Bundler
  participant C as PasskeyWallet
  U->>W: Recipient and amount
  W->>A: Check address
  A-->>W: scam / unknown / not_reported
  W->>A: Estimate fees
  W->>U: Face ID
  W->>A: Signed operation
  A->>A: Check operation, signature, nonce
  A->>T: Start workflow
  T->>B: Submit
  B->>C: Through EntryPoint: check signature, check limit, send ETH
  T->>B: Wait for receipt
  W->>A: Read status
  A-->>W: Timeline
```

### One transfer, one request

Before Face ID, the page builds the full request and calculates both identifiers:

| Identifier | Calculated from | Changes on "Try again"? |
|---|---|---|
| **Transfer ID** | Chain, wallet, nonce, call data (recipient and amount), wallet creation data | Never |
| **Operation hash** | The whole operation, including fees. This is what the passkey signs | Yes, because the fee changes |

The transfer ID is also the workflow ID. The API recalculates both identifiers, and saves the
signed request in Postgres before anything is submitted.

There are two kinds of retry:

| Retry | When | What is sent | Face ID |
|---|---|---|---|
| Automatic | Network or bundler problem | Exactly the same signed operation, same hash | No |
| "Try again" | Transfer expired | The same request with higher fees | Yes, because the hash is new |

### No double spending

1. **The request is frozen.** "Try again" copies the nonce, recipient, amount, and wallet
   creation data from the saved request. Only the two fee fields and the signature may
   differ. The only other request the API accepts for that nonce is a cancellation.
2. **All attempts share one nonce.** The EntryPoint accepts a nonce once, so at most one
   attempt can go through. This is the final guarantee, even if our server has a bug.
3. **Earlier attempts are checked first.** If one already went through, "Try again" shows
   that result and sends nothing.
4. **An expired transfer stays open.** The wallet cannot start another operation until this
   one goes through or is cancelled. Otherwise the old attempt could go through late, and a new transfer with the
   next nonce would send the money a second time.

A wallet therefore has one open operation at a time. Limit changes are delivered the same way.

### Cancelling

An expired transfer offers "Cancel" next to "Try again". A blockchain transfer cannot be
recalled, so cancelling means using up its nonce first:

- The page builds an operation with the same nonce, no call data, and a higher fee than every
  earlier attempt. The visitor confirms it with Face ID.
- It is saved as another attempt of the same transfer and delivered by the same workflow.
- If it goes through first, the transfer can never happen: `cancelled`. If the original goes
  through first, the result is `succeeded` and the page says the cancellation came too late.
- It costs a network fee. For a wallet's first operation it also deploys the wallet, so it
  carries the same creation data.
- If the cancellation itself expires, the visitor can choose "Try again" or "Cancel" again.

The page says "Cancelling…" until the result is known, and never promises success.

### API checks before starting a workflow

1. The sender is a wallet we know.
2. The operation is one plain ETH transfer, one limit change, or a cancellation of the open
   operation.
3. The nonce is current, and the wallet has no other open operation.
4. The passkey signature is valid. Without this check, anyone could post a fake operation and
   block someone else's transfer.

### Statuses

| Status | Timeline message |
|---|---|
| `submitting` | Sending to the bundler, with attempt number and next retry |
| `pending` | Waiting for a block |
| `succeeded` | Sent, with an Etherscan link |
| `rejected` | "Not sent. No ETH was spent." |
| `failed` | "Transfer failed. Only the network fee was spent." |
| `cancelled` | "Transfer cancelled. Only the network fee was spent." |
| `expired` | "Taking too long." with "Try again" and "Cancel" buttons |

`succeeded`, `failed`, `cancelled`, and `rejected` are final. `expired` is not: the transfer is still open.
A transfer is `rejected` only if the bundler never accepted any of its attempts.

### Failures

| Failure | Behaviour |
|---|---|
| Bundler or network is down | Retry with increasing delays |
| Worker stops | Temporal keeps the state; the workflow continues after restart |
| Worker stops between submitting and recording it | The step runs again: it looks for a receipt first, and accepts "already known" |
| Same request arrives twice | The running workflow is reused |
| Nonce already used | Look for receipts of all attempts and report the one that went through |
| 10 minutes pass | Check for a receipt once more, then `expired` |
| An expired attempt goes through later | Opening the transfer checks again and corrects the status |

### Where the timeline comes from

The worker saves each completed step in Postgres. Retry numbers and timing come from
Temporal's description of the running workflow. Neither needs the worker to be online, so
the timeline still works while it restarts. The page asks the API for updates every second
while a transfer is active.

The timeline must show only what really happened; animation never runs ahead of the real
status. Its visual design will be researched in the UI spec.

### Simulated failure

When the switch is on, the first two submissions of that transfer fail on purpose before
reaching the bundler. The third is real. The timeline labels them "simulated". Other
visitors are not affected.

## 7. Scam check

```
              ┌→ GoPlus ────────┐
address → API ┼→ demo list ─────┼→ our decision → page
              └→ future provider┘
```

```ts
interface ScamProvider {
  name: string
  check(address: Address): Promise<ProviderResult>
}

type ProviderResult =
  | { status: 'flagged'; reasons: string[] }
  | { status: 'not_reported' }
  | { status: 'unavailable' }
```

| Provider results | Decision | Page |
|---|---|---|
| At least one flags it | `scam` | Warning, reasons, sources, and a risk checkbox |
| None flag it, at least one is unavailable | `unknown` | "We couldn't fully check this address"; can continue |
| All answer, none flag it | `not_reported` | No warning. Never says "safe" |

- Providers run at the same time, each with a short timeout. Results are cached briefly.
- The decision is one function, so voting or weights can replace it later.
- A new provider is one adapter plus its registration.
- The demo list holds one sample address that the page offers as "try a scammer address".
- This is advice to the user, not enforcement. A hacked page or API could skip it.

## 8. Prepared for later

| Future feature | What is ready now |
|---|---|
| Paymaster | One module builds every operation and has a sponsor step, off for now. It runs before Face ID because the passkey signs the paymaster details. Sponsoring rules and credentials will live on the API. Contracts do not change |
| "Speed up" button | Transfers already hold several attempts. A Temporal signal would add one while the workflow is running |
| More scam providers | Section 7 |
| Temporal Cloud | The Temporal address is a setting |

## 9. Security and abuse

- The page, API, worker, and bundler cannot change a signed operation, only delay it. A
  hacked page could ask the user to sign something else; the daily limit reduces the damage.
- Rate limits per IP address cover every API endpoint, with stricter ones for creating
  wallets and sending.
- The API passes on only the bundler methods it needs, for our EntryPoint and wallets. The
  bundler key stays on the server.
- Postgres, Temporal, and the Temporal UI are not reachable from the internet.
- The contract deployer is a fresh testnet key. It lives in Hardhat's encrypted keystore on the
  owner's computer, outside the repository, and is never placed on the server. Only the user
  deploys.
- Other secrets live in git-ignored `.env` files. Agents must not read or print them.
- The chain is fixed to Sepolia.

## 10. Hosting

One small server runs Docker Compose with Caddy, API, worker, Temporal, and Postgres. The
same setup runs locally, without the public domain. The server needs a domain name, because
passkeys require HTTPS and do not work with a bare IP address.

- Postgres is backed up daily: losing it would stop visitors from finding their wallets.
- Updating the app is one documented command. Short downtime is acceptable for a demo.

**Needed before spec 005:** a server, a domain, and a bundler API key.

## 11. Post-quantum lab

- **Script:** sign and verify one message with ECDSA (secp256k1) and ML-DSA-44. Print key
  sizes, signature sizes, and timings. Check that a changed message fails.
- **Notes:** why Shor's algorithm breaks ECDSA and P-256, why ML-DSA resists it, and how
  ML-KEM, ML-DSA, and SLH-DSA differ.

## 12. Decisions

**Made by the user**

| Decision | Alternative and reason |
|---|---|
| Extend OpenZeppelin's account | Writing ERC-4337 ourselves repeats trusted work |
| Public demo | Localhost only would not let others try it |
| Visitors use a public faucet | Giving ETH automatically needs a funded key on the server |
| Daily limit in the contract | Trusted addresses, backup passkey |
| Scam check off-chain | An on-chain list adds upkeep, and only the user can sign anyway |
| Warn about scams, do not block | The funds belong to the user |
| Several scam providers behind one interface | More can be added later |
| Animated live timeline | A simple status would hide how the system works |
| Stop after 10 minutes, then "Try again" | "Speed up" can come later |
| "Try again" resends the same request with a higher fee | A changed request could cause double spending |
| Expired transfers can be cancelled | Without it, the wallet stays blocked until the transfer goes through |
| Simulated failure switch | Real retries would rarely be seen |
| Server remembers wallets | Browser-only storage is lost too easily |
| Docker Compose on one server | Temporal Cloud is billed by usage; AWS is heavier |
| Temporal instead of an event-driven design | To learn it |
| Opus for the orchestrator, Haiku for the editor | Lower token cost |
| Test-driven development | Tests first, code later |
| One pull request per task; the same editor fixes review findings | The editor keeps its context, and the history stays reviewable |
| Learning pages for new topics only: ERC-4337, passkeys, Temporal, post-quantum | Familiar tools need no explanation |
| Tests live in `tests/` folders | Keeps source folders free of test files |

**Made by Claude, please check**

| Decision | Reason |
|---|---|
| Limit values: 0.01 ETH, UTC day, 24-hour delay for increases | Proposed earlier, not yet confirmed. The delay stops a thief from raising the limit at once |
| One open operation per wallet | Needed to prevent double spending, see section 6 |
| Sonnet for the spec reviewer, Opus for the code reviewer | Strong review balances a cheaper editor, above all for contracts and double spending |
| Pause after every task | Slower, but keeps the owner learning |
| Pimlico as bundler | Its public endpoint reported EntryPoint v0.9 support on 2026-12-14. The URL is a setting |

**Checked on 2026-12-14:** EntryPoint v0.9 is deployed on Sepolia, Sepolia verifies P-256
signatures natively, OpenZeppelin Contracts 5.6.1 includes the modules above, and GoPlus
answered without an API key. Its rate limits are not known.

### Technology stack

Approved by the user on 2026-12-14. Exact versions are pinned in each `package.json`.

| Area | Choice |
|---|---|
| Language | TypeScript on Node 24, pnpm workspace |
| Web | React, Vite, TanStack Query, Tailwind CSS, Motion |
| API | NestJS 12, chosen by the user because it is familiar. Requests are checked with Zod through Nest's built-in `StandardSchemaValidationPipe`; rate limits with `@nestjs/throttler` |
| Database | Postgres, Drizzle |
| Contracts | Solidity, Hardhat 3, OpenZeppelin Contracts 5.6.1 |
| Blockchain access | viem; Pimlico bundler |
| Delivery | Temporal TypeScript SDK |
| Post-quantum | `@noble/post-quantum` |
| Tests | Vitest; Playwright for the whole flow; Hardhat's own runner for contracts |
| Code quality | Biome |
| Hosting | Docker Compose, Caddy |

The worker is plain TypeScript without NestJS: it only runs Temporal. Vitest needs the SWC
plugin for `apps/api`, because Nest relies on decorator metadata.

## 13. Repository and agents

```
CLAUDE.md                     project rules and commands
.claude/agents/               orchestrator, editor, spec-reviewer, code-reviewer
.claude/settings.json         blocks agents from reading .env files
.github/workflows/ci.yml      runs the same checks as `pnpm check`
docs/system-design.md         this file
docs/learn/                   one page per topic the user is learning: why, how, and failures
docs/specs/NNN-name/spec.md   what to build and how we know it is done
docs/specs/NNN-name/tasks.md  ordered tasks and their status
```

### Code folders

```
apps/
  web/    src/  tests/
  api/    src/  tests/
  worker/ src/  tests/
packages/
  contracts/ contracts/  tests/
  shared/    src/  tests/
labs/
  post-quantum/ src/  tests/
tests/
  e2e/          whole-flow browser tests
```

**Tests never sit next to the code they test.** Each package has its own `tests/` folder that
mirrors its source folder: `apps/api/src/scam/decide.ts` is tested by
`apps/api/tests/scam/decide.test.ts`. Tests that cross packages go in the root `tests/`.
`pnpm check` fails if a test file is found inside a source folder.

### Agents

| Agent | Model | Job | Limits |
|---|---|---|---|
| `orchestrator` | Opus | Picks the next task, lists its test cases, briefs the editor, sends work to reviewers, updates `tasks.md` | Does not write product code |
| `editor` | Haiku | Implements one task, test first | Cannot approve its own work |
| `spec-reviewer` | Sonnet | Compares the change with the spec: anything missing or extra? | No file-editing tools |
| `code-reviewer` | Opus | Looks for bugs, security problems, and weak tests | No file-editing tools |

The editor uses the cheapest model, so the thinking happens before and after it: tasks are
small, each brief names the files and exact test cases, and stronger models review the result.
The model is one line in each agent's file.

The orchestrator is the main session, started with `claude --agent orchestrator`. Reviewers
can still run shell commands for tests, so "do not change files" is an instruction there, not
a technical block.

## 14. Spec-driven process

1. **Spec:** written with the user. No code before the user approves it.
2. **Tasks:** small steps, each with a check that proves it is done.
3. **Build and review:** one pull request per task, see below.
4. **Document and explain:** every topic the user is learning has a page in `docs/learn/` that says why we chose it,
   how we use it, and what happens when it fails. The idea is written before the code, and the rest
   with the task that builds it. Then the orchestrator says what changed and which concept it
   shows, then waits for the user. With the user's approval it merges the pull request.
5. **Finish:** `pnpm check` passes on the spec branch, and the user approves its pull request
   into `master`.

### How one task is executed

```mermaid
sequenceDiagram
  actor U as User
  participant O as Orchestrator
  participant E as Editor
  participant R as Reviewers
  O->>E: Start with a detailed brief
  E->>E: Red, green, refactor
  E->>O: Pull request into the spec branch
  O->>R: Review this pull request
  R->>O: Findings, also posted on the pull request
  loop until approved, at most 3 rounds
    O->>E: Same editor: fix these findings
    E->>O: New commits on the same pull request
    O->>R: Same reviewers: check again
  end
  O->>U: Explain the change
  U->>O: Approve
  O->>O: Merge
```

- The orchestrator starts a new editor for each task. For fixes it continues the **same**
  editor, which still remembers the task.
- Reviewers report to the orchestrator and never start the editor themselves. The
  orchestrator removes duplicates and settles contradictions before sending findings on.
- spec-reviewer goes first; code-reviewer starts once the task matches the spec.
- If the session ended and the editor cannot be continued, a new one gets the brief, the pull
  request, and the findings.
- After three failed rounds, the orchestrator stops and asks the user, for example whether to
  use a stronger model for that task.
- Branches: `master` ← `spec/NNN-name` ← `task/NNN-T-name`. Pull requests are merged, not
  squashed, so the red and green commits stay visible.
- All agents use the user's GitHub account, and GitHub does not let an author approve their
  own pull request. Reviewers therefore post a comment ending in `APPROVED` or
  `CHANGES NEEDED`.

### Test-driven development

No product code is written before a test that needs it.

| Step | What happens | Proof |
|---|---|---|
| 1. Red | The editor writes the test cases from the brief and runs them. They must fail because the feature is missing, not because of a typo | Failing output in the report, and a `test:` commit |
| 2. Green | The editor writes the least code that makes them pass | Passing output, and a `feat:` or `fix:` commit |
| 3. Refactor | The editor cleans up while the tests stay green | A `refactor:` commit if anything changed, and `pnpm check` passes |

- Tests are not changed in the green step. If a test is wrong, the editor stops and reports it.
- The code reviewer runs the `test:` commit in a temporary checkout to confirm that it fails.
- Every bug fix starts with a test that reproduces the bug.
- Configuration, documentation, and visual styling have no test-first step. Their tasks name
  another check instead.

If the code needs to differ from the spec, the spec is changed and approved first.

## 15. Roadmap

| Spec | Result | Done when |
|---|---|---|
| 000 Harness | Workspace, agents, templates, CI | Checks pass on the empty workspace |
| 001 Contracts | Wallet and factory on Sepolia | Tests cover valid and invalid signatures, and every daily limit rule. `pnpm check` runs them |
| 002 Passkey wallet | Create, open, fund, and send directly | A Face ID transfer is visible on Etherscan |
| 003 Scam check | Providers, decision, warning | Flagged, unavailable, and unreported cases all work |
| 004 Temporal delivery | Workflow, timeline, failure switch | The worker is stopped midway, and the transfer completes exactly once. A "Try again" with a changed recipient or amount is refused. An expired transfer can be cancelled |
| 005 Public hosting | Demo on its own domain | Someone else completes the flow from the link |
| 006 Post-quantum lab | Script and notes | The comparison prints, and a changed message is rejected |

**Testing:** contract tests, workflow tests with a fake bundler, browser tests using Chrome's
virtual passkey, and a manual Face ID run on Sepolia for each release.

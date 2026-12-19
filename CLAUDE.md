# Passkey Wallet

A public demo wallet on the Sepolia test network: visitors create a smart account with Face ID
or Touch ID and send test ETH. It is a learning project for ERC-4337, passkeys, Temporal, and
post-quantum signatures, so clear code matters more than clever code.

- What we build and why: `docs/system-design.md`
- Work in progress: `docs/specs/NNN-name/spec.md` and `tasks.md`
- Templates for new specs: `docs/specs/_template/`

## Commands

| Command | Purpose |
|---|---|
| `pnpm install` | Install dependencies |
| `pnpm check` | Lint, types, test placement, and tests. Must pass before any pull request |
| `pnpm format` | Fix formatting and simple lint problems |
| `claude --agent orchestrator` | Start building an approved spec |

## Process

1. The user approves a spec. No code before that.
2. The spec is split into small tasks.
3. For each task: failing test (`test:` commit), code (`feat:` or `fix:` commit), refactor, pull
   request, spec review, code review, fixes on the same pull request.
4. The orchestrator updates the learning pages, explains the result, and waits. It merges after the
   user approves.

Branches: `master` ← `spec/NNN-name` ← `task/NNN-T-name`. Merge commits only, never squash.
If the code needs to differ from the spec, the user approves a spec change first.

## Learning pages

`docs/learn/README.md` lists the topics the user is learning. Each has one page: why we chose it, how
we use it, and what happens when it fails. A task that changes one of these topics is not finished
until its page is up to date. Familiar tools, such as Hardhat or React, get no page. Write for a
beginner, and check facts against official sources.

## Folders

`apps/` holds web, api, and worker. `packages/` holds contracts and shared code. `labs/` holds
experiments. Each is created by the spec that first needs it.

`apps/web` follows [Feature-Sliced Design](https://fsd.how/docs/get-started/overview/): layers
`app`, `pages`, `features`, `entities` and `shared`, each importing only from the layers below.
Inside a slice, components go in `ui/`, hooks and logic in `model/`, server calls in `api/`, and
other code imports the slice only through its `index.ts`. Steiger checks this in `pnpm check`.

Tests never sit next to the code they test. Each package has a `tests/` folder that mirrors its
source: `apps/api/src/scam/decide.ts` is tested by `apps/api/tests/scam/decide.test.ts`. Tests
that cross packages go in the root `tests/`.

A spec that adds a package also adds its type check and tests to `pnpm check`. Otherwise CI passes
without running them.

## Code quality

Code is read more often than it is written. Biome enforces the first two rules in `pnpm check`;
reviewers check all of them.

- **One job per function.** Split a function that does several things, even if it still works.
  Biome fails above a cognitive complexity of 10 or 30 lines.
- **Named numbers.** No bare number in source code. Give it a constant whose name says what it is,
  and a comment that says where the value comes from.
- **No copied logic.** Before you write a helper, look for one: `packages/shared` for chain,
  operation and signature code, `@passkey-wallet/shared/testing` and each `tests/helpers/` folder
  for test setup. The second copy of a pattern becomes one shared function.
- **Names say what a thing is.** `checkSendable`, `isFailedWithoutReceipt`, `TEST_GAS_AND_FEES`,
  not `handle`, `data` or `check2`. One thing has one name in every package.
- **Comments say why.** Delete a comment that repeats the code.
- **One way per job.** Follow the pattern the code already uses for the same job: for example,
  services return an outcome and controllers choose the HTTP status.
- Tests follow the same rules. Literal values are fine in tests, and a test may write out a format
  on purpose so that it does not trust the code it checks.

## Safety

- Sepolia only. Never add mainnet configuration.
- Never read, print, or commit `.env` files, including through scripts. Document new variables
  in `env.example` (no leading dot) with fake values.
- Never ask for, read, or create the deployment key. It lives in Hardhat's encrypted keystore, and
  only the user deploys.
- Never weaken, skip, or delete a test to make it pass.
- Never merge without the user's approval. Push only `spec/` and `task/` branches.
- A transfer must never be sent twice. Read section 6 of the system design before changing
  anything about operations, nonces, or retries.

## Contracts

- Use OpenZeppelin Contracts. Do not rewrite what it already provides.
- Never change signature checking.
- Add our own logic only where a spec says so, and test every rule, including attempts to get
  around it.

## Dependencies

Pin exact versions, without `^` or `~`. Look up library APIs in current documentation instead of
relying on memory.

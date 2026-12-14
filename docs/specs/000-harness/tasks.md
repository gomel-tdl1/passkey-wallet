# 000 Harness: tasks

> **For agentic workers:** use superpowers:executing-plans. Steps use checkboxes (`- [ ]`).
> Stop after every task, explain it to the user, and wait.

**Goal:** One command checks everything, and the agreed agents and rules are in place.

**Architecture:** A pnpm workspace with shared tool settings at the root. Harness rules that
can be tested are covered by tests in the root `tests/` folder.

**Tech stack:** Node 24, pnpm 11.23.0, TypeScript 7.0.2, Vitest 5.1.2, Biome 2.6.11

**Spec:** [spec.md](spec.md)

## Global constraints

- Tests live only in `tests/` folders: the root one, or `{apps,packages,labs}/<name>/tests/`.
- Test first: a `test:` commit that fails, then a `feat:` commit that passes. Tests do not
  change in between. Configuration uses the check named in its step.
- Exact dependency versions, no `^` or `~`. `pnpm-lock.yaml` is committed.
- Do not create empty `apps/`, `packages/`, or `labs/` folders.
- Branch: `spec/000-harness`.

## Review focus

Each case has a test in the task shown.

- A misplaced test that is new and not yet committed is still caught (Task 1).
- A tracked test that was deleted or moved is not reported (Task 1).
- File names with spaces or non-English letters are handled (Task 1).
- A misspelled agent name in the orchestrator's list is caught (Task 2).
- `.env.example` stays readable while `.env` is blocked (Task 2).

---

### Task 1: Workspace and `pnpm check`

**Files**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `biome.json`,
  `vitest.config.ts`, `.gitignore`, `.nvmrc`, `tools/check-test-placement.ts`
- Test: `tests/tools/check-test-placement.test.ts`

**Produces:** `pnpm check`, `pnpm format`, and
`findMisplacedTests(files: string[]): string[]`

- [x] **1. Add the configuration**

`package.json`: name `passkey-wallet`, private, `"type": "module"`,
`"packageManager": "pnpm@11.23.0"`, `"engines": { "node": ">=24" }`.

| Script | Command |
|---|---|
| `check` | `pnpm lint && pnpm typecheck && pnpm check:tests && pnpm test` |
| `lint` | `biome check .` |
| `format` | `biome check --write .` |
| `typecheck` | `tsc --noEmit` |
| `check:tests` | `node tools/check-test-placement.ts` |
| `test` | `vitest run` |

Dev dependencies: `@biomejs/biome` 2.6.11, `@types/node` 24.10.1, `typescript` 7.0.2,
`vitest` 5.1.2.

| File | Required settings |
|---|---|
| `pnpm-workspace.yaml` | packages `apps/*`, `packages/*`, `labs/*` |
| `tsconfig.json` | target `ES2024`; module and resolution `NodeNext`; `strict`, `noUncheckedIndexedAccess`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `skipLibCheck`; types `node`; include `tools`, `tests`, `vitest.config.ts` |
| `biome.json` | schema 2.6.11; git ignore file on; Markdown excluded; spaces; line width 100; single quotes; semicolons `asNeeded` |
| `vitest.config.ts` | include `tests/**/*.test.ts` and `{apps,packages,labs}/*/tests/**/*.test.ts`; exclude `**/node_modules/**`, `tests/e2e/**` (Playwright), and `packages/contracts/**` (Hardhat) |
| `.gitignore` | `node_modules/`, `dist/`, `.env`, `.env.local` |
| `.nvmrc` | `24` |

Run `pnpm install && pnpm lint`. Expected: no errors.
Commit: `chore: add workspace configuration`

- [x] **2. Write the failing tests**

```ts
test('flags tests next to source code', () => {
  expect(
    findMisplacedTests([
      'apps/api/src/scam/decide.test.ts',
      'apps/web/src/Send.spec.tsx',
      'packages/contracts/contracts/Wallet.t.sol',
      'apps/api/src/__tests__/helper.ts',
    ]),
  ).toHaveLength(4)
})

test('accepts tests inside tests folders, and ordinary files', () => {
  expect(
    findMisplacedTests([
      'tests/tools/check-test-placement.test.ts',
      'apps/api/tests/scam/decide.test.ts',
      'packages/contracts/tests/Wallet.t.sol',
      'apps/api/src/scam/decide.ts',
      'docs/specs/000-harness/spec.md',
    ]),
  ).toEqual([])
})

test('does not accept a tests folder inside src', () => {
  expect(findMisplacedTests(['apps/api/src/tests/a.test.ts'])).toEqual([
    'apps/api/src/tests/a.test.ts',
  ])
})
```

Three more tests run the script in a temporary git repository and check its exit code and
error output:

| Test name | Setup | Expected |
|---|---|---|
| `reports an uncommitted misplaced test` | untracked `apps/api/src/мой тест.test.ts` | exit code 1; stderr contains that exact path |
| `ignores a deleted test` | commit `apps/api/src/a.test.ts`, then delete it from disk | exit code 0 |
| `ignores files excluded by git` | `.gitignore` has `dist/`; file `dist/a.test.ts` | exit code 0 |

Run `pnpm test`. Expected: FAIL, because `tools/check-test-placement.ts` does not exist.
Commit: `test: cover test placement check`

- [x] **3. Implement `tools/check-test-placement.ts`**

Export `findMisplacedTests`. When run directly (`import.meta.main`), read paths from
`git ls-files -z --cached --others --exclude-standard` in the current folder, skip paths that
no longer exist, print `Test outside a tests/ folder: <path>` to stderr for each result, and
set exit code 1 if there are any.

Run `pnpm check`. Expected: all four parts pass.
Commit: `feat: fail the check when a test is misplaced`

---

### Task 2: Agents and `.env` protection

**Files**
- Create: `.claude/agents/orchestrator.md`, `.claude/agents/editor.md`,
  `.claude/agents/spec-reviewer.md`, `.claude/agents/code-reviewer.md`,
  `.claude/settings.json`
- Test: `tests/harness/agents.test.ts`

**Consumes:** `pnpm check` from Task 1

- [x] **1. Write the failing tests**

Read the fields between the first two `---` lines as `key: value` pairs; no YAML library.

| Test name | Assertion |
|---|---|
| `each agent uses the agreed model` | orchestrator `opus`, editor `haiku`, spec-reviewer `sonnet`, code-reviewer `opus` |
| `each agent name matches its file name` | `name` equals the file name without `.md` |
| `orchestrator can continue an agent` | its `tools` include `SendMessage` |
| `orchestrator can start exactly the other three agents` | names in `Agent(...)` equal the other agent file names |
| `reviewers have no editing or agent tools` | `tools` equals `Read, Grep, Glob, Bash` for both |
| `editor cannot start agents` | `disallowedTools` equals `Agent` |
| `env files are blocked and the example is not` | `permissions.deny` equals `["Read(**/.env)", "Read(**/.env.local)"]` |

Run `pnpm test`. Expected: FAIL, because the files do not exist.
Commit: `test: cover agent models, tools, and env rules`

- [x] **2. Create the settings and agents**

Orchestrator tools: `Agent(editor, spec-reviewer, code-reviewer), SendMessage, Read, Grep,
Glob, Edit, Write, Bash, AskUserQuestion`. `SendMessage` lets it continue the same editor.

Each file has a one-sentence `description` and these instructions:

| Agent | Instructions |
|---|---|
| `orchestrator` | Read `CLAUDE.md`, the spec, and `tasks.md` first. Refuse to build from a spec that is not approved. Take one task at a time. The brief contains: goal, exact files, interfaces, every test case with expected values, commands, and what not to touch. Start a new editor per task. Send its pull request to spec-reviewer, then code-reviewer. Send findings with file and line to the same editor with `SendMessage`, and re-reviews to the same reviewers. After three failed rounds, stop and ask the user. Edit only `docs/`. After each task: tick it in `tasks.md`, explain what changed and the concept it shows, and wait for the user. Merge a task pull request (merge commit, no squash) only after the user approves it |
| `editor` | Do only the briefed task. Red: write the tests, run them, confirm they fail because the feature is missing, commit `test:`. Green: least code to pass, tests unchanged, commit `feat:` or `fix:`. Refactor with tests green. Run `pnpm check`. Push the `task/NNN-T-name` branch and open a pull request into the spec branch. Put fixes on the same pull request as new commits. Never merge. If the brief is unclear or a test looks wrong, stop and report. Look up library APIs in current documentation instead of guessing. Report: files changed, failing output, passing output, commits, pull request link, doubts |
| `spec-reviewer` | Compare the commits with the spec and task, not with the editor's report. List anything missing, different, or extra, with file and line. Do not comment on style. Do not change files. Post the result as a pull request comment. End with `APPROVED` or `CHANGES NEEDED` |
| `code-reviewer` | Check out the `test:` commit in a temporary git worktree, confirm the tests fail for the right reason, then remove the worktree. Run `pnpm check` on the branch. Look for bugs, security problems, and tests that would pass with broken code. For contracts and delivery, look especially for ways around the daily limit and for double spending. Give file, line, and a concrete failure for each problem. Do not change files. Post the result as a pull request comment. End with `APPROVED` or `CHANGES NEEDED` |

Run `pnpm check`. Expected: pass.
Commit: `feat: add project agents and env protection`

- [x] **3. Try it**

The user runs `claude --agent orchestrator` and asks: "Which agents can you start?"
Expected: the header shows `@orchestrator`, and it names the three agents.

---

### Task 3: Project rules and templates

**Files**
- Create: `CLAUDE.md`, `docs/specs/_template/spec.md`, `docs/specs/_template/tasks.md`

- [x] **1. Write `CLAUDE.md`**, at most 80 lines, with these sections:

| Section | Content |
|---|---|
| Project | One paragraph and links to the system design and `docs/specs/` |
| Commands | `pnpm install`, `pnpm check`, `pnpm format`, `claude --agent orchestrator` |
| Process | Approved spec, tasks, red, green, refactor, pull request, review, fix, explain, wait, merge |
| Folders | The tests rule with one example |
| Safety | Sepolia only. Never read, print, or commit `.env` files, including through scripts. Never weaken a test to make it pass. No merge without approval. Push only `spec/` and `task/` branches |
| Contracts | Use OpenZeppelin. Never change signature checking. Our own logic only as the spec says |

- [x] **2. Write the templates**

`spec.md`: Status, Goal, What we build, Not included, Done when, Known limits.
`tasks.md`: Goal, Spec, Global constraints, Review focus, then one sample task with Files,
Interfaces, test cases, commands, and the red and green commits.

Check: every path and command named in `CLAUDE.md` exists, and `pnpm check` passes.
Commit: `docs: add project rules and spec templates`

---

### Task 4: CI

**Files**
- Create: `.github/workflows/ci.yml`

- [ ] **1. Write the workflow**

Runs on `pull_request` and on `push` to `master`, with `contents: read` permission only. One Ubuntu job:
`actions/checkout@v7`, `pnpm/action-setup@v6` (version comes from `package.json`),
`actions/setup-node@v7` with `.nvmrc` and the pnpm cache, then
`pnpm install --frozen-lockfile` and `pnpm check`.

- [ ] **2. Check it without GitHub**

Clone the branch into a temporary folder and run the last two commands there.
Expected: both pass. The workflow itself is confirmed on the pull request below.
Commit: `ci: run pnpm check on pull requests`

- [ ] **3. Open the pull request**

Push `spec/000-harness` and open a pull request into `master`. Run spec-reviewer and
code-reviewer on it. Expected: CI passes and both reviewers end with `APPROVED`. The user
merges it.

---

### Review fixes

Found by the code reviewer on pull request 1. Numbers match its comment.

- [x] 1. Vitest runs every file name that the placement check accepts
- [x] 2. A misplaced test that git already tracks is covered by a test
- [x] 3. Tests require each agent's description, first line, and instructions
- [x] 4. The orchestrator pushes the spec branch; the editor starts from the copy on GitHub
- [x] 5. After a merge, the orchestrator updates the spec branch, then ticks, commits, and pushes
- [x] 6. The editor formats before the `test:` commit and pushes only what it checked
- [x] 7. Review worktrees are created outside the repository
- [x] 8. The code reviewer checks the pull request's latest commit
- [ ] 9. Spec 001 adds its type check and contract tests to `pnpm check` (rule is in `CLAUDE.md`)
- [ ] 10. Ignore and block other `.env` files. Changes the spec, so the user decides
- [x] 11. Tests do not depend on the developer's commit signing settings
- [x] 12. The orchestrator's full tool list is tested

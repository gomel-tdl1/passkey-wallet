# 000 Harness: spec

Status: waiting for approval
Design: [system-design.md](../../system-design.md), sections 13 and 14

## Goal

Prepare the repository so that every later spec is built the same way: by the agreed agents,
test first, with one command that checks everything.

## What we build

1. **Workspace:** pnpm, TypeScript, Vitest, and Biome (formatting and linting). Folders under
   `apps/`, `packages/`, and `labs/` are created by the specs that need them, not now.
2. **`pnpm check`:** runs lint, type check, test placement check, and tests. It stops at the
   first failure.
3. **Test placement check:** fails and names the file if a test is outside a `tests/` folder.
4. **Agents:** orchestrator, editor, spec-reviewer, and code-reviewer, with the models and
   limits from the design.
5. **`.env` protection:** Claude Code settings that deny reading `.env` and `.env.local`.
6. **`CLAUDE.md`:** the rules every agent follows.
7. **Templates** for `spec.md` and `tasks.md`.
8. **CI:** GitHub Actions runs `pnpm check` on every pull request and on every push to `master`.

## Not included

Product code, contracts, Docker, and deployment.

## Needed from the user

A GitHub repository. Pull requests and CI do not work without one.

## Done when

- `pnpm check` passes on a fresh clone after `pnpm install`.
- A test placed in a source folder makes `pnpm check` fail and names that file.
- Tests confirm each agent's model and tools, and the `.env` rules.
- `claude --agent orchestrator` starts and can see the three other agents.

## Known limits

- The `.env` rule blocks Claude's file tools and commands such as `cat .env`. It does not
  block a script that opens the file. `CLAUDE.md` forbids that as an instruction.
- Reviewers have no file-editing tools but can run shell commands, so "do not change files"
  is an instruction for them.

## Who builds it

The agents do not exist yet, so the current Claude Code session builds this spec. From spec
001 on, the orchestrator and its agents do the work. This spec is one pull request into
`master`, reviewed by the new reviewer agents.

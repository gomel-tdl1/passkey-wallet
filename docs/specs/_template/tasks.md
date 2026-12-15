# NNN Name: tasks

**Goal:** One sentence.

**Spec:** [spec.md](spec.md)

## Global constraints

- Rules that apply to every task, with exact values from the spec.

## Learning pages

| Page in `docs/learn/` | Started before | Completed in |
|---|---|---|
| `name.md` | Task N | Task N |

## Review focus

Inputs or failures the spec implies but does not spell out. Each has a test in the task shown.

- Condition, and what should happen (Task N).

---

### Task 1: Name

**Files**
- Create: `path/to/file.ts`
- Test: `path/to/tests/file.test.ts`

**Interfaces**
- Consumes: names and types from earlier tasks
- Produces: `name(parameter: Type): ReturnType`

- [ ] **1. Red: write the failing tests**

| Test name | Input | Expected |
|---|---|---|
| `describes one behaviour` | exact input | exact result |

Run `pnpm test`. Expected: FAIL, because ...
Commit: `test: ...`

- [ ] **2. Green: implement**

What the signature and tests leave open, in one or two lines.

Run `pnpm check`. Expected: pass.
Commit: `feat: ...`

- [ ] **3. Open the pull request**

From `task/NNN-1-name` into `spec/NNN-name`.

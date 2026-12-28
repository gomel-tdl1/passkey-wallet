# 003 Scam check: tasks

> Run with `claude --agent orchestrator`. The orchestrator stops after every task, explains it,
> and waits for the user.

**Goal:** Before Face ID, the page warns when the recipient has been reported as a scam, with the
reason and the source, and Send waits for an "I understand the risk" tick.

**Architecture:** `apps/api/src/scam/` holds the providers (GoPlus and the demo list) behind one
`ScamProvider` interface, a pure `decide` function, and `GET /scam-checks/:address` with a cache
and a rate limit. `apps/web` asks the API, never GoPlus. The `check-recipient` feature shows the
answer, and the wallet page plugs it into `send-transfer`, which waits for it before Face ID.

**Tech stack:** what spec 002 already uses: NestJS, `@nestjs/throttler`, Zod, React, TanStack
Query, Vitest. No new dependency.

**Spec:** [spec.md](spec.md)

## Global constraints

- GoPlus: `GET {GOPLUS_URL}/api/v1/address_security/{address}`, no API key, no `chain_id`.
  `GOPLUS_URL` is a setting of the API only, in `env.example` as `https://api.gopluslabs.io`.
- Demo address `0x5Ca1Ab1e00000000000000000000000000000000`. Reason: "Sample scam address for
  trying the warning. Sending here loses the ETH." Source: "Passkey Wallet demo list".
- 3-second timeout per provider, 10-minute cache of `flagged` and `not_reported` keyed by the
  lower-case address, `unavailable` never cached, 30 checks per minute per IP address. Each value
  is a named constant with a comment pointing to the spec.
- The API never refuses a transfer because of a scam check. Nothing in `transfers/` changes.
- The page never says "safe". `not_reported` shows nothing.
- Tests never call the real GoPlus. They use fake providers or a recorded GoPlus answer saved under
  `apps/api/tests/scam/fixtures/`.
- The address check reuses `addressSchema` from `apps/api/src/common/hex.schemas.ts`.

## Learning pages

None. The scam check is not one of the topics in `docs/learn/README.md`, and the spec, approved
on 2026-12-20, adds none.

## Review focus

Inputs or failures the spec implies but does not spell out. Each has a test in the task shown.

- GoPlus returns a flag equal to `"1"` that our reason table does not know: still `flagged`, with
  the reason "Reported by GoPlus: {field name}" so nothing is hidden (Task 2).
- GoPlus gives `number_of_malicious_contracts_created` as a string, such as `"0"` or `"3"`
  (Task 2).
- GoPlus flags an address with an empty `data_source`: `flagged`, with the source "GoPlus"
  (Task 2).
- The same address asked in upper case, then lower case: one GoPlus call (Task 3).
- A cached answer older than 10 minutes: GoPlus is asked again (Task 3).
- GoPlus is unavailable while the demo list flags the address: `scam`, with GoPlus listed in
  `unavailable` (Task 3).
- The page's request fails: no automatic retries that hold Send back. It shows the `unknown`
  message at once (Task 4).
- The recipient changes away and back to the same flagged address: the tick is cleared (Task 4).
- Send pressed while the check is running: no Face ID prompt, and a message says why (Task 4).

## Calls I made, please check

| Call | Reason |
|---|---|
| The service, not the GoPlus adapter, applies the 3-second timeout, and passes an `AbortSignal` that cancels the provider's outside request | One place for the rule, a fake provider that never answers tests it, and no request to GoPlus stays open after the page has its answer. Added 2026-12-20 at the user's request |
| The cache keeps each provider's answer for each address, not the whole response | When GoPlus is unavailable but the demo list answered, the next request still asks GoPlus again, as the spec asks |
| An unknown GoPlus flag gets the reason "Reported by GoPlus: {field name}" | The spec says every flag counts and the page shows the exact reason. A new GoPlus field should not be lost |
| The wallet page connects `check-recipient` to `send-transfer` through a prop | Feature-Sliced Design forbids one feature importing another. `send-transfer` takes an optional `useRecipientGuard` hook, and the page passes the one from `check-recipient` |
| Send pressed during the check shows "The recipient is still being checked. Press Send again in a moment." | The same pattern as the fee that is still being worked out. "One way per job" |
| The check logic is in `check-recipient/model/useRecipientCheck.ts`, and the `useRecipientGuard` the page passes in is in `check-recipient/ui/useRecipientGuard.tsx` | It returns what the page shows, and `model/` must not import `ui/`. Approved by the user with pull request #22 |
| The demo address lives once, in `packages/shared/src/scam.ts`, and `readField` moved to `apps/web/src/shared/lib/json/` | "No copied logic": the API and the page share the address, and the new code reuses `readField` within Feature-Sliced Design's rules. Approved by the user with pull request #22 |
| Five tasks, the last one run by you on `localhost` | Like spec 002's Task 7: the real GoPlus answer is checked by a person, not by CI |

---

### Task 1: API: provider interface, demo list, and decision

**Branch:** `task/003-1-scam-decision`

- [x] **Done 2026-12-20:** merged in pull request #19.

- `apps/api/src/scam/provider.ts`: `ScamProvider` and `ProviderResult` exactly as in the spec.
- `apps/api/src/scam/demo-list.ts`: the demo list provider with the one address, matched in any
  letter case. It never answers `unavailable`.
- `apps/api/src/scam/decide.ts`: `decide(results)` returns `scam`, `unknown`, or `not_reported`
  from the spec's table, with `findings` (provider, reasons, sources) and `unavailable`
  (provider names).
- Tests (`apps/api/tests/scam/decide.test.ts`, `demo-list.test.ts`): every row of the decision
  table, including flagged plus unavailable, no providers at all treated as `unknown`, and the
  demo address in lower, upper, and mixed case; any other address is `not_reported`.

### Task 2: API: GoPlus provider

**Branch:** `task/003-2-goplus`

- [x] **Done 2026-12-20:** merged in pull request #20.

- `GOPLUS_URL` in `config.ts` and `env.example`, read only by the GoPlus provider.
- `apps/api/src/scam/goplus.ts`: calls GoPlus, parses the answer with Zod, and maps it with the
  spec's rules. One table turns each known flag into a plain reason, for example `stealing_attack`
  → "Reported for stealing attacks". `contract_address` and `data_source` are not flags.
- Sources come from `data_source`, split on commas and trimmed.
- Tests (`apps/api/tests/scam/goplus.test.ts`) against a recorded GoPlus answer and edits of it:
  flagged with its reasons and sources; `code` 1 and no flag; `number_of_malicious_contracts_created`
  above 0 alone; an unknown flag; an empty `data_source`; another `code`; HTTP 500; a network
  error; a body that does not parse. The request has no `chain_id` and no key.

### Task 3: API: `GET /scam-checks/:address`

**Branch:** `task/003-3-scam-endpoint`

- [x] **Done 2026-12-23:** merged in pull request #21.

- `ScamChecksService` runs every registered provider at the same time, each with a 3-second
  timeout that turns into `unavailable`, then calls `decide`. Each provider gets an `AbortSignal`
  that fires at the timeout, and GoPlus passes it to `fetch`, so the request is cancelled.
- Cache in memory: each provider's `flagged` or `not_reported` answer for 10 minutes, keyed by
  provider and lower-case address. `unavailable` is never stored. The clock is injected so tests
  move it forward.
- `ScamChecksController`: Zod address check (400 when malformed), the spec's JSON response, and
  `@Throttle(perMinute(SCAM_CHECKS_PER_MINUTE))` with `SCAM_CHECKS_PER_MINUTE = 30` in
  `common/rate-limits.ts`.
- Registration in `app.module.ts`: the two providers in one list, so a new provider is one line.
- Tests (`apps/api/tests/scam/scam-checks.controller.test.ts`) with fake providers, as the spec's
  "Done when" lists: flagged by one provider; flagged by the demo list only; not reported by all;
  one unavailable and none flagged; a provider that times out (fake timers); a GoPlus answer with
  an unknown `code`; the cache (second request does not call GoPlus, an unavailable answer is not
  kept, upper and lower case share one entry, expiry after 10 minutes); a malformed address; the
  31st request in a minute gets 429.

### Task 4: Web: check the recipient before Face ID

**Branch:** `task/003-4-web-check-recipient`

- [x] **Done 2026-12-23:** merged in pull request #22.

- `entities/scam-check`: `fetchScamCheck(address)` and the response type.
- `features/check-recipient`:
  - `model/useRecipientGuard`: runs the check with TanStack Query once the recipient is a valid
    address, keyed by the lower-case address, with no retries. A failed check counts as
    `unknown`. It holds the "I understand the risk" tick, cleared whenever the recipient changes.
    It returns whether Send must wait, whether it is blocked, and the view to show.
  - `ui/`: the warning with every reason and its sources and the checkbox for `scam`; "We couldn't
    fully check this address." for `unknown`; nothing for `not_reported`; the "Try a scammer
    address" link that fills in the demo address.
- `features/send-transfer`: takes an optional `useRecipientGuard` prop. Send does not open Face ID
  while the check runs or while a `scam` warning is not ticked. With no prop, it works as today.
- `pages/wallet`: passes `useRecipientGuard` from `check-recipient` to `SendTransfer`.
- Tests (`apps/web/tests/features/check-recipient/CheckRecipient.test.tsx` and additions to
  `send-transfer` tests) against a fake API: warning and checkbox for `scam`; the `unknown`
  message; nothing for `not_reported`; a failed check shown as `unknown` without retries; the tick
  cleared on a new recipient and on the same one typed again; the link fills the demo address;
  the passkey is never asked for before the check answers or before the tick. Existing send tests
  keep their names and assertions. Steiger passes.

### Task 5: Try it on `localhost`

**Branch:** `task/003-5-localhost-run`

- [x] **Done 2026-12-28:** merged in pull request #23. The user ran it on `localhost` on 2026-12-23 and reported "Everything works". The real address came from our GoPlus tests, not from GoPlus examples, which none of the pages checked showed.

- The README gets a short "Scam check" section: how to try the demo address, and that the check is
  advice, not protection.
- The user runs the app. "Try a scammer address" shows the warning. A real address that GoPlus
  reports, chosen together from GoPlus's own examples, shows GoPlus's reasons and sources. The
  orchestrator records both results, with the date, in the README.

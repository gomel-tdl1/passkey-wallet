# 003 Scam check: spec

Status: approved 2026-12-20
Design: [system-design.md](../../system-design.md), sections 2 (step 4) and 7

## Goal

Before Face ID, the page tells the visitor if the recipient address has been reported as a scam,
with the reason and the source. The visitor can still send after ticking "I understand the risk".

## What we build

1. **Providers in `apps/api`**, behind one interface, as in the design:

   ```ts
   interface ScamProvider {
     name: string
     check(address: Address, signal: AbortSignal): Promise<ProviderResult>
   }
   type ProviderResult =
     | { status: 'flagged'; reasons: string[]; sources: string[] }
     | { status: 'not_reported' }
     | { status: 'unavailable' }
   ```

   - **GoPlus:** `GET https://api.gopluslabs.io/api/v1/address_security/{address}`, with no API
     key and no `chain_id` (see "Calls I made"). The base URL is a setting, `GOPLUS_URL`, in
     `env.example`.
     - `code` 1 and any flag equal to `"1"` or the number 1, or `number_of_malicious_contracts_created` above 0:
       `flagged`. Each flag becomes one plain reason from a single table, for example
       `stealing_attack` → "Reported for stealing attacks". `contract_address` is not a flag.
     - `code` 1 and no flag: `not_reported`.
     - Anything else, such as another `code`, an HTTP error, a timeout, or an answer that does not
       parse: `unavailable`.
     - The sources are GoPlus's `data_source` list, for example "SlowMist, GoPlus, BlockSec".
   - **Demo list:** a list in our code with one sample address that no one controls,
     `0x5Ca1Ab1e00000000000000000000000000000000`. It is flagged with the reason "Sample scam
     address for trying the warning. Sending here loses the ETH." and the source "Passkey Wallet
     demo list". It never answers `unavailable`.

2. **The decision** is one pure function over all provider results, as in the design:

   | Provider results | Decision |
   |---|---|
   | At least one flags it | `scam` |
   | None flag it, at least one is unavailable | `unknown` |
   | All answer, none flag it | `not_reported` |

3. **`GET /scam-checks/:address`** in the API. It checks the address with Zod, runs every provider
   at the same time with a 3-second timeout each. When the time is up, the
   abort signal passed to the provider cancels its outside request, so no call to GoPlus stays
   open. It returns:

   ```json
   {
     "address": "0x…",
     "decision": "scam",
     "findings": [{ "provider": "GoPlus", "reasons": ["…"], "sources": ["SlowMist"] }],
     "unavailable": ["GoPlus"]
   }
   ```

   - Answers that providers gave (`flagged` and `not_reported`) are kept in memory for 10 minutes,
     keyed by the lower-case address. `unavailable` is never kept, so the next request tries
     again.
   - Rate limit: 30 requests per minute per IP address.

4. **The page, between "Fill in" and Face ID** (a `check-recipient` feature in the
   Feature-Sliced layout):
   - The check runs once the recipient is a valid address, next to the fee quote.
   - `scam`: a warning with every reason and its sources, and an "I understand the risk"
     checkbox. Send stays disabled until it is ticked. Changing the recipient clears the tick.
   - `unknown`: "We couldn't fully check this address." Send stays enabled.
   - `not_reported`: nothing is shown. The page never says "safe".
   - The check itself fails (network error, API error): treated as `unknown`.
   - While the check runs, Send waits for it, so Face ID never opens before the answer.
   - A "Try a scammer address" link fills in the demo address.

## Not included

- Blocking transfers. The API does not refuse a transfer to a flagged address: the funds belong
  to the visitor (design section 12, "Warn about scams, do not block").
- More providers. The interface makes one more an adapter and one registration line.
- Token, NFT, or contract checks. Only the recipient of an ETH transfer is checked.
- A shared cache for several API servers. Spec 005 runs one.

## Done when

- API tests with fake providers cover: flagged by one provider, flagged by the demo list only,
  not reported by all, one unavailable and none flagged, a provider that times out, a GoPlus
  answer with an unknown `code`, the cache (a second request does not call GoPlus again, and an
  unavailable answer is not kept), a malformed address, and the rate limit.
- Unit tests cover the decision table and the GoPlus flag-to-reason mapping, using a recorded
  GoPlus answer.
- Page tests against a fake API cover: the warning and checkbox for `scam`, the message for
  `unknown`, nothing for `not_reported`, a failed check shown as `unknown`, the tick cleared on a
  new recipient, and Face ID never opening before the check answers or before the tick.
- On `localhost`, "Try a scammer address" shows the warning, and a real address that GoPlus
  reports shows GoPlus's reasons.

## Known limits

- This is advice, not protection. A changed page or API could skip it.
- "Not reported" does not mean safe. New scam addresses are not in any list yet.
- GoPlus's free rate limits are not published. When it refuses, the page says "We couldn't fully
  check this address", and the cache keeps repeated checks of one address cheap.
- GoPlus's lists come mostly from main networks, not Sepolia. Scammers reuse addresses across
  networks, so a report still means something here.
- The API sends the recipient address to GoPlus. The visitor's IP address and wallet are not sent.

## Calls I made, please check

| Call | Reason |
|---|---|
| No `chain_id` in the GoPlus call | Sepolia (11155111) is not in GoPlus's documented chain list. Checked on 2026-12-19: without `chain_id`, the flags are the same as with `chain_id=1`, and `contract_address`, the only chain-specific field, is left out. We never call a main network ourselves |
| The API calls GoPlus, not the page | Keeps one place for timeouts, caching, the rate limit, and later API keys, as the design's diagram shows |
| Every GoPlus flag counts, including `mixer` and `sanctioned` | The page shows the exact reason, so the visitor decides. Dropping flags would hide information |
| Demo address `0x5Ca1Ab1e00000000000000000000000000000000` | Easy to recognise, and almost certainly owned by no one. ETH sent there is lost, which the reason says. Written in its checksum form (EIP-55), the only mixed-case form the form accepts; corrected on 2026-12-23 |
| 3-second timeout, 10-minute cache, 30 checks per minute | Short enough not to hold up the form, long enough to spare GoPlus while one visitor types and retries |
| No learning page | The scam check is not one of the topics in `docs/learn/README.md`. You decide if it should be |

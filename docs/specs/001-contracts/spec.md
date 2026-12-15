# 001 Contracts: spec

Status: approved 2026-12-14; tokens and NFTs added with the user's approval on 2026-12-15
Design: [system-design.md](../../system-design.md), sections 4, 6, and 9

## Goal

A passkey wallet with a daily spending limit, tested against the real EntryPoint v0.9 code and
deployed to Sepolia. There is no web page yet; that is spec 002.

## What we build

1. **OpenZeppelin files:** `AccountWebAuthn.sol` and `AccountFactory.sol`, copied from
   OpenZeppelin's tutorial. Only comments and formatting may differ.
2. **`PasskeyWallet.sol`:** our contract. It inherits `AccountWebAuthn` and adds the limit.
   The shared implementation contract cannot be initialized.
3. **Daily limit:**

   | Rule | Value |
   |---|---|
   | Default limit | 0.01 ETH |
   | Day | Starts at 00:00 UTC |
   | What counts | All ETH in an `execute` call, added together. Network fees do not count |
   | Lower the limit | Works at once, and cancels a pending increase |
   | Set the current limit again | Cancels a pending increase |
   | Raise the limit | Works after 24 hours. A new request replaces the old one and restarts the wait |
   | Who can change it | Only the wallet itself, through an operation signed with the passkey |
   | Calls that send no ETH | Always allowed, even when the limit is used up |

4. **Tokens and NFTs:** tests prove the wallet can receive and send ERC-20 tokens, ERC-721 NFTs,
   and ERC-1155 NFTs, each with an operation signed by the passkey. The contracts do not change for
   this. The daily limit counts ETH only.
5. **Deployment:** a Hardhat Ignition module for Sepolia, published source code, and the
   deployed addresses saved in the repository.
6. **`pnpm check`** also compiles, type-checks, and tests the contracts.
7. **Learning pages** for ERC-4337 and passkeys.
8. **Harness leftovers** from the review of pull request 1, including protection for every
   `.env` and `.env.*` file. Example files are named `env.example`, without the leading dot, so
   they stay readable.

## Interface of the limit

```solidity
uint256 public constant DEFAULT_DAILY_LIMIT = 0.01 ether;
uint256 public constant RAISE_DELAY = 1 days;

error DailyLimitExceeded(uint256 requested, uint256 remaining);
event DailyLimitChanged(uint256 newLimit);                           // works at once
event DailyLimitRaiseRequested(uint256 newLimit, uint256 effectiveAt);

function dailyLimit() public view returns (uint256);                 // the limit right now
function spentToday() public view returns (uint256);
function pendingDailyLimit() public view returns (uint256 newLimit, uint256 effectiveAt); // zeros if none
function setDailyLimit(uint256 newLimit) external;
```

## Security

- The Sepolia deployment key is a new key used for nothing else. The user stores it in
  Hardhat's encrypted keystore, outside the repository. Agents never see it, and the user runs
  the deployment. This replaces the `.env` file that the system design suggested for this key.
- Contracts are not upgradeable. A bug means deploying new contracts, with new wallet addresses.

## Not included

Web page, bundler, limits for tokens, backup passkey, paymaster.

## Needed from the user

- Approval of this spec.
- For the last task only: a little Sepolia ETH from a faucet, and about ten minutes to deploy.

## Done when

- `pnpm check` runs all contract tests, locally and in CI.
- Every rule in the table has a test, including attempts to get around it.
- A test shows that two attempts with the same nonce send ETH once, and that a cancellation
  stops the original.
- The contracts are on Sepolia with published source code.

## Known limits

- Very high network fees can still drain ETH, because fees do not count.
- After an operation, unused prepaid fees stay in the wallet's deposit at the EntryPoint and pay
  for later operations. Withdrawing that deposit does not count as spending either. Spec 002
  shows it as part of the balance.
- Two days' limits can be spent close together around midnight UTC.
- Tokens and NFTs have no daily limit. If the passkey is misused, they can all be sent at once.

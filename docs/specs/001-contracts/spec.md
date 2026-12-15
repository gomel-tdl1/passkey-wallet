# 001 Contracts: spec

Status: done 2026-12-15. Approved 2026-12-14. Changed with the user's approval on 2026-12-15: tokens and NFTs added,
the daily limit removed
Design: [system-design.md](../../system-design.md), sections 4, 6, and 9

## Goal

A passkey wallet that holds and sends ETH, tokens, and NFTs, tested against the real EntryPoint v0.9 code and
deployed to Sepolia. There is no web page yet; that is spec 002.

## What we build

1. **OpenZeppelin files:** `AccountWebAuthn.sol` and `AccountFactory.sol`, copied from
   OpenZeppelin's tutorial. Only comments and formatting may differ.
2. **`PasskeyWallet.sol`:** our contract. It inherits `AccountWebAuthn`, and only locks the shared
   implementation contract so that it cannot be initialized.
3. **Tokens and NFTs:** tests prove the wallet can receive and send ERC-20 tokens, ERC-721 NFTs,
   and ERC-1155 NFTs, each with an operation signed by the passkey. The contracts do not change for
   this.
4. **Deployment:** a Hardhat Ignition module for Sepolia, published source code, and the
   deployed addresses saved in the repository.
5. **`pnpm check`** also compiles, type-checks, and tests the contracts.
6. **Learning pages** for ERC-4337 and passkeys.
7. **Harness leftovers** from the review of pull request 1, including protection for every
   `.env` and `.env.*` file. Example files are named `env.example`, without the leading dot, so
   they stay readable.

## Security

- The Sepolia deployment key is a new key used for nothing else. The user stores it in
  Hardhat's encrypted keystore, outside the repository. Agents never see it, and the user runs
  the deployment. This replaces the `.env` file that the system design suggested for this key.
- Contracts are not upgradeable. A bug means deploying new contracts, with new wallet addresses.

## Not included

Web page, bundler, spending limits, backup passkey, paymaster.

A daily ETH limit was planned. The user removed it on 2026-12-15: once the wallet sends tokens and
NFTs, a limit on ETH alone would protect only part of the funds.

## Needed from the user

- Approval of this spec.
- For the last task only: a little Sepolia ETH from a faucet, and about ten minutes to deploy.

## Done when

- `pnpm check` runs all contract tests, locally and in CI.
- Tests prove that only the owner's passkey can move ETH, tokens, and NFTs.
- A test shows that two attempts with the same nonce send ETH once, and that a cancellation
  stops the original.
- The contracts are on Sepolia with published source code.

## Known limits

- There is no spending limit. Anyone who can use the passkey can send everything at once.
- After an operation, unused prepaid fees stay in the wallet's deposit at the EntryPoint and pay
  for later operations. Spec 002 shows it as part of the balance.

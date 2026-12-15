# Contracts

The smart contracts for the passkey wallet. They run on Ethereum's Sepolia test network, which
uses test ETH that has no value.

## What is here

- `contracts/AccountWebAuthn.sol`: the smart account that checks passkey signatures. Copied from
  OpenZeppelin's tutorial.
- `contracts/AccountFactory.sol`: creates one wallet per passkey by copying the shared
  implementation. Copied from OpenZeppelin's tutorial.
- `contracts/PasskeyWallet.sol`: our contract. It locks the shared implementation so that nobody
  can take it over.
- `tests/`: tests that run the contracts on a local test network. Run them with `pnpm test`.
- `ignition/modules/PasskeyWallet.ts`: the deployment script, which deploys the implementation and
  the factory.

## Deploy to Sepolia

Only you deploy. The agents never run these steps, and they never see your keys.

1. Create a new account in a wallet app, and use it only for this deployment. Never reuse an
   account that holds anything of value.
2. Send it a little Sepolia ETH from a public faucet. 0.05 ETH is plenty.
3. Get a Sepolia RPC URL. A public one works: `https://ethereum-sepolia-rpc.publicnode.com`.
   A URL from a provider that contains an API key is a secret too, so keep it out of files and
   chats.
4. In `packages/contracts`, run `pnpm hardhat keystore set SEPOLIA_RPC_URL`, then
   `pnpm hardhat keystore set SEPOLIA_PRIVATE_KEY`. Hardhat asks for each value and, the first
   time, a password. The values are encrypted in a file in your home folder, not in this project.
5. Run `pnpm hardhat ignition deploy ignition/modules/PasskeyWallet.ts --network sepolia`.
   Hardhat asks for the keystore password and for confirmation. If it stops halfway, run the same
   command again: Ignition continues where it stopped.
6. Publish the source code. The addresses are in
   `ignition/deployments/chain-11155111/deployed_addresses.json`.
   Run `pnpm hardhat verify sourcify --network sepolia IMPLEMENTATION_ADDRESS`, then
   `pnpm hardhat verify sourcify --network sepolia FACTORY_ADDRESS IMPLEMENTATION_ADDRESS`.
7. Tell the orchestrator that you are done. Do not commit anything. The orchestrator checks and
   commits the deployment folder.

## What can go wrong

| Problem | What to do |
|---|---|
| Not enough ETH | Add more Sepolia ETH, then run the same command again. |
| Wrong keystore password | Run the command again. If you forgot the password, create a new account, then set both values again. |
| Deployment interrupted | Run the same command again. Ignition continues where it stopped. |
| Verification fails | Run it again later. The contracts work without it. |

## Deployed addresses

Deployed to Sepolia on 2026-12-15. The source code of both contracts is published on Sourcify
as an exact match.

| Contract | Address |
|---|---|
| `PasskeyWallet`, the shared implementation | [`0x69511c00a52CE7c8A3fE2593f3882adBFAA07d99`](https://sepolia.etherscan.io/address/0x69511c00a52CE7c8A3fE2593f3882adBFAA07d99) ([source](https://repo.sourcify.dev/11155111/0x69511c00a52CE7c8A3fE2593f3882adBFAA07d99)) |
| `AccountFactory` | [`0x9C23391242FAe760c602e6E179454d5A50e7275A`](https://sepolia.etherscan.io/address/0x9C23391242FAe760c602e6E179454d5A50e7275A) ([source](https://repo.sourcify.dev/11155111/0x9C23391242FAe760c602e6E179454d5A50e7275A)) |

The full deployment record is in `ignition/deployments/chain-11155111`. Never send ETH to the
implementation address: its placeholder key is public.

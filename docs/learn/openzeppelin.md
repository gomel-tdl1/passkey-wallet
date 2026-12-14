# OpenZeppelin Contracts: tested building blocks

## In one minute

Contracts hold real money, and after deployment they usually cannot be repaired. Writing everything
yourself is like building your own lock for a bank vault.

**OpenZeppelin Contracts** is a free library of ready-made, reviewed Solidity code. You take the
blocks you need and add your own rules on top.

| Term | Meaning | Comparison |
|---|---|---|
| **Inheritance** | `contract B is A`: B gets everything that A can do | A new car model built on an existing one |
| **Override** | B replaces one function of A with its own version | The same car with different brakes |
| **`super`** | "Now run the original version too" | Your check first, then the normal brakes |
| **Audit** | Outside experts look for security problems | A safety inspection |
| **Factory** | A contract that creates other contracts | A workshop that makes wallets |
| **Clone** | A tiny contract that borrows its code from one shared contract | Many shops using one instruction book |

## Why we need it

A passkey wallet must read WebAuthn data, check P-256 signatures, and follow the ERC-4337 rules
exactly. A single mistake there could let a stranger spend the money. OpenZeppelin already wrote and
tested these parts.

## Why this and not something else

| Option | Good | Bad | Decision |
|---|---|---|---|
| **OpenZeppelin** | Widely used; audit reports are public; has passkey and ERC-4337 parts; easy to extend | It is a library, not a finished wallet, so we put the parts together | **Chosen** |
| Writing it ourselves | You learn every detail | Months of work and a high risk of a costly mistake | Not chosen |
| A ready-made wallet from another project | Less Solidity to write | Harder to add our own daily limit; we depend on their design | Not chosen |

## How it works

```mermaid
flowchart BT
  P["PasskeyWallet (ours): daily limit"] --> A["AccountWebAuthn (from their tutorial): puts the parts together"]
  A --> X["Account: ERC-4337 rules"]
  A --> S["SignerWebAuthn: checks passkeys"]
  A --> E["ERC7821: runs transfers"]
```

When a transfer arrives:

1. `Account` and `SignerWebAuthn` check the signature. We do not touch this part.
2. Our `execute` checks the daily limit.
3. `super.execute` runs OpenZeppelin's original code, which sends the ETH.

Every user gets their own wallet with its own address and money. To save gas, each wallet is a
**clone**: it holds only its own data and borrows the code from one shared contract.

## How we use it

| Part | Where | State |
|---|---|---|
| `AccountWebAuthn.sol`, `AccountFactory.sol` | Copied from their tutorial into `packages/contracts/contracts` | Not built yet, spec 001, Task 2 |
| `PasskeyWallet.sol` | Our contract | Not built yet, spec 001, Tasks 2 to 4 |
| Version | 5.6.1, pinned exactly, so an update never arrives by surprise | Planned |

The library has been audited. The two tutorial files are examples that show how to use it, so we do
not assume they were audited too. We test them ourselves.

## What can go wrong

These are the planned answers. The proof column is completed as the tests are written.

| Failure | What the user sees | What the system does | Proof |
|---|---|---|---|
| A stranger tries to become the owner of a wallet | Nothing | A wallet can be set up only once, error `InvalidInitialization` | Spec 001, Task 2 |
| A stranger tries to take over the shared contract | Nothing | It is locked when it is created | Spec 001, Task 2 |
| A wallet is created with a broken public key | An error; no wallet | OpenZeppelin refuses the key | Spec 001, Task 2 |
| Our override has a mistake | Depends on the mistake | This is the only risky code that is ours, so it gets the most tests | Spec 001, Tasks 3 and 4 |
| A bug is found in OpenZeppelin | Depends on the bug | Deployed contracts do not change. We would deploy a new version and users would move their ETH | Known limit |

## Try it yourself

Open the [audit reports](https://github.com/OpenZeppelin/openzeppelin-contracts/tree/master/audits)
and find the one for version 5.6. Look only at the summary: how many problems were found, and how
serious were they? Even very good code gets findings.

## Check yourself

<details>
<summary>1. What exactly is our own code in the wallet?</summary>

The daily limit and the functions to change it. The signature check and the sending of ETH come from
OpenZeppelin.
</details>

<details>
<summary>2. What would happen if our <code>execute</code> forgot to call <code>super.execute</code>?</summary>

The limit would be checked, but no ETH would ever be sent. Our version replaces the original completely
unless we call it.
</details>

<details>
<summary>3. A thousand people use clones of one shared contract. Can they spend each other's money?</summary>

No. Clones share only the code. Each one has its own address, owner, and balance.
</details>

## Learn more

- [OpenZeppelin Contracts documentation](https://docs.openzeppelin.com/contracts/5.x/)
- [The tutorial we build on: WebAuthn smart accounts](https://docs.openzeppelin.com/contracts/5.x/learn/webauthn-smart-accounts)
- [Audit reports](https://github.com/OpenZeppelin/openzeppelin-contracts/tree/master/audits)

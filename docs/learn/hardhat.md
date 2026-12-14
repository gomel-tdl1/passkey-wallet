# Hardhat: a workshop for contracts

## In one minute

Solidity code cannot run directly on your computer. It must be translated, tested, and sent to a
blockchain. **Hardhat** does all three.

The most useful part is a **simulated blockchain** inside your computer. It starts in a moment, the
money is imaginary, and you can even move the clock. Think of a flight simulator: crash as often as
you like.

| Term | Meaning |
|---|---|
| **Compile** | Translate Solidity into code that Ethereum can run |
| **ABI** | The list of a contract's functions, so that other programs know how to call it |
| **Deploy** | Put a contract on a blockchain. It gets an address, and the code cannot be edited |
| **Ignition** | Hardhat's deployment tool. It remembers what is already done |
| **Keystore** | An encrypted file for secrets, protected by a password |

## Why we need it

Our daily limit depends on time: "raising it takes 24 hours". In a simulated blockchain we can move
the clock forward a day and check it in milliseconds. We can also play the attacker as often as we
want, for free.

## Why this and not something else

| Option | Good | Bad | Decision |
|---|---|---|---|
| **Hardhat 3** | Tests in TypeScript, the language of the rest of our project; simulated blockchain, deployment, and keystore in one tool | Many plugins to understand | **Chosen** |
| Foundry | Very popular and fast; tests in Solidity | A second toolset. Our tests must act like a passkey, which is easier in TypeScript | A good choice, but not for this project |
| Remix, in the browser | Nothing to install | No good fit for automatic tests or teamwork | Not chosen |

## How it works

```mermaid
flowchart LR
  S[Solidity files] -->|compile| A[Bytecode + ABI]
  A --> L[Simulated blockchain]
  T[TypeScript tests] --> L
  A -->|Ignition + your key| N[Sepolia]
  N --> R[Addresses saved in the repository]
```

1. **Compile.** Mistakes in the code show up here first.
2. **Test.** Each test gets a fresh simulated blockchain, so tests do not affect each other.
3. **Deploy.** Only after every test passes, and only by you.

Our simulated blockchain contains a copy of the real EntryPoint contract from Sepolia. So the tests
check our wallet against the same code that it will meet later.

## How we use it

| Part | Where | State |
|---|---|---|
| Settings | `packages/contracts/hardhat.config.ts` | Not built yet, spec 001, Task 2 |
| Tests | `packages/contracts/tests` | Not built yet, spec 001, Tasks 2 to 5 |
| Deployment | `packages/contracts/ignition` | Not built yet, spec 001, Task 5 |

Your deployment key goes into Hardhat's encrypted keystore, which is stored in your home folder and
not in the project. You type the password yourself, so no agent sees the key.

## What can go wrong

These are the planned answers. The proof column is completed as the tests are written.

| Failure | What you see | What the system does | Proof |
|---|---|---|---|
| A test fails | `pnpm check` stops, and CI turns red | The change is not merged | Spec 001, Task 2 |
| Internet fails in the middle of a deployment | The command stops | Ignition saved its progress. Run the same command again and it continues | Their documentation |
| You deploy twice by accident | "Nothing new to deploy" | Ignition sees that the work is done | Their documentation |
| The deployment account has too little ETH | An error | Add test ETH and run the command again | Not tested |
| You forget the keystore password | The key cannot be read | Create a new test account. The deployed contracts are not affected, because the deployer has no special rights over them | By design |
| The contract has a bug after deployment | Depends on the bug | The code cannot be edited. Deploy a new version at a new address | Known limit |

## Try it yourself

This works after Task 2. In `packages/contracts`, run `pnpm test`. You will see the list of things we
tried to break, each with a check mark.

## Check yourself

<details>
<summary>1. Why not test directly on Sepolia?</summary>

Every step there takes seconds, needs test ETH, and cannot be undone. And you cannot move the clock 24
hours forward.
</details>

<details>
<summary>2. If every test passes, is the contract free of bugs?</summary>

No. Tests prove only what they check. That is why a reviewer also asks which mistakes the tests would
miss.
</details>

<details>
<summary>3. Why is the deployment key kept outside the project folder?</summary>

The project is public on GitHub. A key inside the folder could be published by one wrong command.
</details>

## Learn more

- [Hardhat documentation](https://hardhat.org/docs)
- [Deploying with Ignition](https://hardhat.org/docs/guides/deployment/using-ignition)
- [The encrypted keystore](https://hardhat.org/docs/plugins/hardhat-keystore)
- [Foundry, the main alternative](https://getfoundry.sh/)

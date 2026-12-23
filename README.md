# Passkey Wallet

A demo wallet on the Sepolia test network. You create a smart account with Face ID or Touch ID,
then send test ETH from it. It runs only on Sepolia, and it is a learning project for ERC-4337,
passkeys, Temporal, and post-quantum signatures.

- [System design](docs/system-design.md): what we build and why.
- [Learning pages](docs/learn/README.md): the technologies, one page each.

## Requirements

- Node.js 24 (`engines` in `package.json`, and `.nvmrc`).
- pnpm 11.23.0 (`packageManager` in `package.json`). Run `corepack enable` to get it.
- Docker, for Postgres.
- A browser with passkeys. We test Safari or Chrome on a Mac with Touch ID. An iPhone with its
  browser's QR code flow may also work, but we have not tested it with this setup.

Passkeys work on `http://localhost`, so you do not need HTTPS for local runs.

## Setup

Run these commands in the repository root, in order.

Running the wallet never needs the deployment key, so you do not need it.
Never paste a key or the contents of `.env` into an issue, a log, or a chat.

1. Install the dependencies:

   ```sh
   pnpm install
   ```

2. Copy the settings file and fill in your own values:

   ```sh
   cp env.example .env
   ```

   Open `.env` and change these values:
   - `SEPOLIA_RPC_URL`: the Sepolia RPC URL from your own provider account. Keep the key out of
     anything you share.
   - `POSTGRES_PASSWORD`: any password you choose. Use the same password in `DATABASE_URL`.
   - `DATABASE_URL`: the same as in `env.example`, with your `POSTGRES_PASSWORD` in place of
     `change-me`.

   Leave `API_PORT` at `3001`. The web dev server sends `/api` calls to port 3001, and that port
   is fixed in `apps/web/vite.config.ts`.

   `BUNDLER_URL` can stay as it is. It is a public endpoint that needs no key.

   `GOPLUS_URL` can stay as it is too. It is GoPlus's public scam-report endpoint and needs no key.

3. Create `apps/web/.env` with one line. Vite reads this file, and it does not read the root
   `.env`:

   ```sh
   echo "VITE_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com" > apps/web/.env
   ```

   The page sends this URL to every visitor's browser. Use a public endpoint with no key.

4. Start Postgres:

   ```sh
   docker compose up -d
   ```

   Docker Compose reads `POSTGRES_PASSWORD` from the root `.env`. Check that the database is
   healthy with `docker compose ps`.

5. Create the database tables:

   ```sh
   pnpm --filter @passkey-wallet/api db:migrate:local
   ```

6. Build the API:

   ```sh
   pnpm --filter @passkey-wallet/api build
   ```

7. Start the API. It reads the root `.env` and listens on 127.0.0.1 only. Leave it running:

   ```sh
   pnpm --filter @passkey-wallet/api start:local
   ```

8. In a second terminal, start the web dev server:

   ```sh
   pnpm --filter @passkey-wallet/web dev
   ```

9. Open the address that Vite prints. It is usually <http://localhost:5173>.

## First real transfer

This uses real passkeys and real test ETH on Sepolia. Use only a small amount.

1. Choose **Create a wallet**. Read the warning: a lost passkey means a lost wallet, and there is
   no recovery.
2. Choose **I understand, create my passkey**. Approve the prompt with Face ID or Touch ID.
3. Copy the wallet address from the wallet screen.
4. In the **Fund your wallet** section, use one of the faucet links. Each faucet has its own rules, and
   one may refuse you. Send test ETH to your address from one of them.
5. Wait for the balance to show the new ETH. The balance updates by itself.
6. In the **Send** section, fill in Recipient and Amount (ETH). Use a recipient address that you control, and a small amount such as 0.001 ETH.
   The page shows the most the fee can cost.
7. Choose **Send**, and approve with Face ID or Touch ID.
8. Watch the status. When it says **Transfer sent.**, choose **View on Etherscan** to open the
   transaction.

If you leave the page, choose **Open my wallet** on the start page to open the wallet again. This
uses your passkey.

## Scam check

Before Face ID, the page asks the API whether the recipient has been reported as a scam. The API
asks GoPlus, a public scam-report service, and a small demo list of our own. The page never calls
GoPlus itself.

The API reads GoPlus's address from `GOPLUS_URL` in the root `.env`. Keep the value from
`env.example`, `https://api.gopluslabs.io`. It needs no key. If `GOPLUS_URL` is missing, the API
stops with "Invalid settings".

To try the warning without risking ETH:

1. Open your wallet and go to the **Send** section.
2. Choose **Try a scammer address**. It fills Recipient with
   `0x5Ca1Ab1e00000000000000000000000000000000`, the one address on our demo list. No one is
   known to control it, so ETH sent there is lost.
3. A red box says **This address has been reported as a scam.** Under **Demo list** it gives the
   reason "Sample scam address for trying the warning. Sending here loses the ETH." and
   "Sources: Passkey Wallet demo list".
4. **Send** stays disabled until you tick **I understand the risk**. Do not send to this address.

What the page can show under Recipient:

- **The warning**: at least one list reported the address. It shows every reason and its sources.
- **"We couldn't fully check this address."**: a list did not answer within 3 seconds, or the
  check failed. You can still send.
- **Nothing**: no list reported the address. This does not mean it is safe.

The check is advice, not protection:

- The API never refuses a transfer because of it, and a changed page or API could skip it.
- New scam addresses are not in any list yet.
- GoPlus's lists come mostly from main networks, not Sepolia. Scammers reuse addresses across
  networks, so a report still means something here.
- The API sends the recipient address to GoPlus, and nothing about your wallet. GoPlus sees the
  internet address of the computer that runs the API. In a local run, that computer is yours.

## Scam check, record

The first run of the scam check on `localhost`, by hand, with the steps above.

- Date: 2026-12-23.
- Demo address `0x5Ca1Ab1e00000000000000000000000000000000`: **Try a scammer address** showed the
  warning under **Demo list**, with its reason and source. **Send** stayed disabled until
  **I understand the risk** was ticked.
- Real address `0x098B716B8Aaf21512996dC57EB0615e2383E2f96`, the address in our recorded GoPlus
  answer (`apps/api/tests/scam/fixtures/goplus-flagged.json`): the page showed the warning under
  **GoPlus**, with its reasons and sources. The exact live reasons and sources were not written
  down, and GoPlus's lists can change.
- Result reported by the person who ran it: "Everything works."

## Troubleshooting

- **The API stops with "Invalid settings".** A setting is missing or not a valid URL. The message
  names the setting, but not its value. Check the root `.env`.
- **The API uses a value from another project.** `--env-file` does not override a variable that is
  already set in your shell, such as a `DATABASE_URL` exported by another project. Unset it with
  `unset DATABASE_URL`, or open a fresh terminal.
- **The API cannot reach Postgres, or migrations fail with a connection error.** Run
  `docker compose ps` and check that `postgres` is healthy. Check that `DATABASE_URL` has the
  same password as `POSTGRES_PASSWORD`. Postgres sets its password only when the volume is first
  created. To change it, run `docker compose down -v`. This deletes the local database.
- **Port 3001 is in use.** Another process has the port, so the API cannot listen. Find it with
  `lsof -nP -iTCP:3001 -sTCP:LISTEN`, then stop it. The web dev server calls port 3001 only, so
  do not change `API_PORT`.
- **Every page call fails.** The API is not running. Start it in its own terminal and try again.
- **"Not enough ETH."** The wallet does not hold the amount, plus the most the fee can cost. Get
  more test ETH from a faucet, or send a smaller amount.
- **"We could not work out the fee for this transfer."** The page could not get the fee. Check
  the recipient and amount, then try again. If it keeps failing, check that `BUNDLER_URL` is the
  value from `env.example`. The public bundler has rate limits we do not know yet.
- **"The fee is still being worked out."** Wait a moment and try again.
- **"The wallet has a transfer in progress or its nonce changed. Nothing was sent."** The wallet
  already has an open transfer. Wait until it finishes, then send again.
- **"Not sent. No ETH was spent."** The server or the bundler refused the transfer, so nothing was
  sent.
- **"Transfer failed. Only the network fee was spent."** The transfer was sent, but it failed on
  chain. Open the transaction on Etherscan to see why.
- **"Waiting for a block".** The transfer is sent, but the page has not seen it in a block yet.
  Wait, then open the Etherscan link. The page has no retry or cancel yet. Spec 004 adds them.
  The API refuses a second transfer from the same wallet while this one is open.
- **"We could not tell whether the transfer was sent."** The page does not know if the transfer
  went through. Check the Etherscan link before you choose **Send again**. The same signed
  transfer can go through only once.
- **A passkey made on `localhost` does not open on another domain.** A passkey belongs to the
  domain where it was made. A wallet made on `localhost` will not open on the public site.

## First real transfer, record

The first transfer with a real passkey (Touch ID or Face ID) on Sepolia. It was also the wallet's
first operation, so the same transaction deployed the wallet.

- Date: 2026-12-19, Sepolia block 12369714.
- Wallet address: [0x9970083ae26337E70E96ea20ef8f1AC79a8cA5Ad](https://sepolia.etherscan.io/address/0x9970083ae26337E70E96ea20ef8f1AC79a8cA5Ad)
- Transaction hash: [0xaddd15c953e638fa6df39f4c9f40f8a5cd536447408bd0acd57da5fc3a008474](https://sepolia.etherscan.io/tx/0xaddd15c953e638fa6df39f4c9f40f8a5cd536447408bd0acd57da5fc3a008474)
- Operation hash: `0xa9e058fe194234d18790a2cb5103d21717853b7cffeeb19c32a5f3d3066c4822`
- What the receipt shows: the transaction went to EntryPoint v0.9; `AccountDeployed` for the
  wallet; `UserOperationEvent` with nonce 0 and success; 0.01 ETH from the wallet to
  `0x43B9533ce1c71558161583F0104de4054bD58f8A`; an actual fee of 0.0000926 ETH, paid by the
  wallet.

## Checks and specs

- `pnpm check`: lint, types, test placement, and tests. It needs no secrets.
- `docs/specs/NNN-name/spec.md` and `tasks.md`: the work in progress, one folder per spec.
- `docs/specs/_template/`: the templates for a new spec.
- `CLAUDE.md`: the rules for people and agents who change the code.

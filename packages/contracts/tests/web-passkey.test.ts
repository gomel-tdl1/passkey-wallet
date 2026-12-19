import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { buildOperation, encodeInitData } from '@passkey-wallet/shared'
import { TEST_GAS_AND_FEES } from '@passkey-wallet/shared/testing'
import { type Browser, chromium, type Page, type Route } from '@playwright/test'
import { type Hex, parseEther } from 'viem'
import { createServer } from 'vite'
import { type Context, createWallet, freshAddress, setup, submit } from './helpers/setup.ts'

// The page is the real Vite app. Only the API is replaced, by a fake that keeps wallets in memory.
const webRoot = resolve(import.meta.dirname, '../../../apps/web')
const PASSKEY_MODULE = '/src/shared/lib/passkey/index.ts'
const FUNDING = parseEther('1')
const PAYMENT = parseEther('0.01')

type StoredWallet = { passkeyId: string; publicKeyX: Hex; publicKeyY: Hex; address: string }

async function startWebApp() {
  // Passkeys need a domain name as their RP ID, so the page is served on localhost, not 127.0.0.1.
  const server = await createServer({
    configFile: resolve(webRoot, 'vite.config.ts'),
    root: webRoot,
    logLevel: 'warn',
    server: { host: 'localhost' },
  })
  await server.listen()
  const url = server.resolvedUrls?.local[0]
  if (!url) throw new Error('The web app did not start')
  return { url, close: () => server.close() }
}

// A virtual authenticator in Chrome. It behaves like Face ID or Touch ID: a discoverable key, user
// verification, and no prompt to tap.
async function addVirtualPasskey(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('WebAuthn.enable')
  await session.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}

// The two API routes the page uses, answered from memory. The address comes from the same factory
// as the test's, so the test can deploy the wallet the page showed.
async function fakeApi(context: Context) {
  let stored: StoredWallet | undefined

  async function answerApiRequest(route: Route): Promise<void> {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (request.method() === 'POST' && path === '/api/wallets') {
      const body = request.postDataJSON() as Omit<StoredWallet, 'address'>
      const address = await context.factory.read.predictAddress([
        encodeInitData(body.publicKeyX, body.publicKeyY),
      ])
      stored = { ...body, address: address.toLowerCase() }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(stored),
      })
      return
    }
    if (request.method() === 'GET' && stored && path === `/api/wallets/${stored.passkeyId}`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(stored),
      })
      return
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
  }

  return { answerApiRequest, saved: () => stored }
}

test('a wallet created and opened in Chrome signs an operation that the local EntryPoint accepts', async () => {
  const context = await setup()
  // Vite and the browser are closed only if they started, so a failed start cannot leave a server
  // running and hang the run.
  let app: Awaited<ReturnType<typeof startWebApp>> | undefined
  let browser: Browser | undefined
  try {
    app = await startWebApp()
    browser = await chromium.launch()
    const page = await browser.newPage()
    const api = await fakeApi(context)
    // Only the API's own paths. The app's source folder also has an api/ folder, which must load.
    await page.route((url) => url.pathname.startsWith('/api/'), api.answerApiRequest)
    await addVirtualPasskey(page)
    await page.goto(app.url)

    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/api/wallets'),
    )
    await page.getByRole('button', { name: 'Create a wallet' }).click()
    await page.getByRole('button', { name: 'I understand, create my passkey' }).click()
    await saved
    const wallet = api.saved()
    assert.ok(wallet)
    await page.getByText(wallet.address).waitFor()

    await page.reload()
    await page.getByRole('button', { name: 'Open my wallet' }).click()
    await page.getByText(wallet.address).waitFor()

    // Deploy and fund the wallet the page created, then have the page's own passkey sign a transfer.
    const deployed = await createWallet(
      context,
      { x: wallet.publicKeyX, y: wallet.publicKeyY },
      { funded: FUNDING, deployed: true },
    )
    assert.equal(deployed.address.toLowerCase(), wallet.address)
    const recipient = freshAddress()
    const operation = buildOperation({
      sender: deployed.address,
      nonce: 0n,
      to: recipient,
      value: PAYMENT,
      ...TEST_GAS_AND_FEES,
    })
    const signature = await page.evaluate(
      async ({ modulePath, operation, passkeyId }) => {
        const passkey = await import(/* @vite-ignore */ modulePath)
        return passkey.signOperation(operation, passkeyId)
      },
      { modulePath: PASSKEY_MODULE, operation, passkeyId: wallet.passkeyId },
    )

    const outcome = await submit(context, { ...operation, signature })

    assert.equal(outcome.success, true)
    assert.equal(await context.publicClient.getBalance({ address: recipient }), PAYMENT)
  } finally {
    await browser?.close()
    await app?.close()
  }
})

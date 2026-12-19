import type { WalletRecord } from '@passkey-wallet/shared'

// The wallet's address. Funding and sending come in a later task.
export function WalletView({ wallet }: { wallet: WalletRecord }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold">Your wallet</h1>
      <p className="mt-4 text-stone-700">Address on Sepolia</p>
      <code className="mt-1 block break-all rounded bg-stone-100 p-3 text-sm">
        {wallet.address}
      </code>
    </section>
  )
}

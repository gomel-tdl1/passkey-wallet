import type { WalletRecord } from '@passkey-wallet/shared'
import { formatEther } from 'viem'
import { useWalletBalance } from '@/entities/wallet/index.ts'
import { SEPOLIA_FAUCETS } from '../model/faucets.ts'
import { CopyAddress } from './CopyAddress.tsx'

// The address, the balance, and links to public faucets. The balance updates by itself.
export function FundWallet({ wallet }: { wallet: WalletRecord }) {
  const balance = useWalletBalance(wallet.address)

  return (
    <section>
      <h2 className="text-lg font-semibold">Fund your wallet</h2>
      <p className="mt-2 text-stone-700">Address on Sepolia</p>
      <CopyAddress address={wallet.address} />
      <p className="mt-4 text-stone-700">
        Balance: <span className="font-medium">{balanceText(balance)}</span>
      </p>
      <p className="mt-4 text-stone-700">
        Get free test ETH from one of these public faucets. Note that faucets have their own rules,
        so one may refuse you.
      </p>
      <ul className="mt-2 list-inside list-disc">
        {SEPOLIA_FAUCETS.map((faucet) => (
          <li key={faucet.url}>
            <a className="underline" href={faucet.url} target="_blank" rel="noopener noreferrer">
              {faucet.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function balanceText(balance: ReturnType<typeof useWalletBalance>): string {
  if (balance.data !== undefined) return `${formatEther(balance.data)} ETH`
  if (balance.isError) return 'We could not read the balance yet'
  return 'Reading the balance…'
}

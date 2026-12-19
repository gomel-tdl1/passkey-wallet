import { CreateWallet, type CreateWalletProps } from '@/features/create-wallet/index.ts'

// The create-wallet screen. The feature holds its steps; the page only places them.
export function CreateWalletPage(props: CreateWalletProps) {
  return <CreateWallet {...props} />
}

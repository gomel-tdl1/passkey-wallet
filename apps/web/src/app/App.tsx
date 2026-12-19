import { QueryProvider } from './providers/QueryProvider.tsx'
import { WalletFlow } from './routes/WalletFlow.tsx'

export function App() {
  return (
    <QueryProvider>
      <main className="mx-auto max-w-md px-4 py-12">
        <WalletFlow />
      </main>
    </QueryProvider>
  )
}

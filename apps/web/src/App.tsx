import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { WalletFlow } from './flow/WalletFlow.tsx'

export function App() {
  const [queryClient] = useState(() => new QueryClient())

  return (
    <QueryClientProvider client={queryClient}>
      <main className="mx-auto max-w-md px-4 py-12">
        <WalletFlow />
      </main>
    </QueryClientProvider>
  )
}

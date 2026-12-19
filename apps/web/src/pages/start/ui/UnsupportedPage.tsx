import { Alert } from '@/shared/ui/index.ts'

// Without passkeys the page cannot make a wallet safely, so it offers neither button.
export function UnsupportedPage() {
  return (
    <section>
      <h1 className="text-2xl font-semibold">Passkey wallet</h1>
      <Alert>
        This browser does not support passkeys, so no wallet can be created here. Try a current
        version of Chrome, Safari or Edge.
      </Alert>
    </section>
  )
}

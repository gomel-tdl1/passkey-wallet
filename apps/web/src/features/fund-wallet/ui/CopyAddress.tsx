import { useState } from 'react'
import type { Address } from 'viem'
import { Button } from '@/shared/ui/index.ts'

const COPIED_LABEL = 'Copied'
const COPY_LABEL = 'Copy address'

// The address in full, with a button that copies it. The label says "Copied" for a moment.
export function CopyAddress({ address }: { address: Address }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    await navigator.clipboard.writeText(address)
    setCopied(true)
  }

  return (
    <div className="mt-1 flex items-start gap-3">
      <code className="block flex-1 break-all rounded bg-stone-100 p-3 text-sm">{address}</code>
      <Button variant="secondary" onClick={copy} className="shrink-0 py-2 text-sm">
        {copied ? COPIED_LABEL : COPY_LABEL}
      </Button>
    </div>
  )
}

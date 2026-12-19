import type { ReactNode } from 'react'

// A message the visitor must see, such as a refusal or an error.
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 text-red-800">
      {children}
    </p>
  )
}

import type { ButtonHTMLAttributes } from 'react'

const VARIANT_CLASSES = {
  primary: 'rounded-lg bg-stone-900 px-4 py-3 font-medium text-white',
  secondary: 'rounded-lg border border-stone-900 px-4 py-3 font-medium',
  text: 'py-2 text-stone-700',
} as const

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT_CLASSES
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  return (
    <button
      type="button"
      className={`${VARIANT_CLASSES[variant]} disabled:opacity-50 ${className}`}
      {...props}
    />
  )
}

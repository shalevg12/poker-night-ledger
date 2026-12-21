import type { ReactNode } from 'react'
import { ChipStack } from './ChipStack'

export function GoldButton({ children, disabled, withChips, onClick }: { children: ReactNode; disabled?: boolean; withChips?: boolean; onClick?: () => void }) {
  return (
    <button type="button" className="gold-btn" aria-disabled={disabled ? 'true' : undefined} onClick={() => { if (!disabled) onClick?.() }}>
      {withChips && <ChipStack colors={['gold', 'red']} scale={0.5} />}
      {children}
    </button>
  )
}

import type { ReactNode } from 'react'
import { GlassPanel } from './GlassPanel'

export function ActionDock({ children }: { children?: ReactNode }) {
  return <GlassPanel className="dock">{children}</GlassPanel>
}

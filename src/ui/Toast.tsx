import type { ReactNode } from 'react'
import { Icon } from './Icon'

export type ToastKind = 'chip' | 'offline' | 'error'

// Fetched up front: once the connection is gone it is too late to load it.
new Image().src = '/assets/table/wifi-off.svg'

export function Toast({ kind, children }: { kind: ToastKind; children: ReactNode }) {
  return (
    <div className={kind === 'chip' ? 'toast' : 'toast danger'} role={kind === 'chip' ? 'status' : 'alert'}>
      {kind === 'chip' && <img src="/assets/table/chip.png" alt="" width={28} height={23} />}
      {kind === 'offline' && <Icon name="wifi-off" />}
      <span>{children}</span>
    </div>
  )
}

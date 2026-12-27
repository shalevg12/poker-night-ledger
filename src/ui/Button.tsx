import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type Kind = 'gold' | 'ghost' | 'danger'
type Shared = { kind?: Kind; icon?: IconName; loading?: boolean; children: ReactNode }

export function Button({ kind = 'gold', icon, loading, disabled, className = '', children, ...rest }: Shared & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`btn btn-${kind} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {icon && !loading && <Icon name={icon} />}
      <span className="btn-label">{loading ? 'רגע…' : children}</span>
    </button>
  )
}

export function LinkButton({ kind = 'gold', icon, className = '', children, ...rest }: Omit<Shared, 'loading'> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={`btn btn-${kind} ${className}`} target="_blank" rel="noreferrer" {...rest}>
      {icon && <Icon name={icon} />}
      <span className="btn-label">{children}</span>
    </a>
  )
}

export function IconButton({ icon, label, className = '', ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} {...rest}><Icon name={icon} /></button>
}

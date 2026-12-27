import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

export function Field({ label, help, error, ...input }: { label: string; help?: ReactNode; error?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  const note = error ?? help
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...input} />
      {note && <div id={`${id}-note`} className={error ? 'field-note danger' : 'field-note'} role={error ? 'alert' : undefined}>{note}</div>}
    </div>
  )
}

export function Options({ label, wrap, children }: { label: string; wrap?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <div id={id} className="field-label">{label}</div>
      <div className={wrap ? 'options wrap' : 'options'}>{children}</div>
    </div>
  )
}

export function Option({ selected, onClick, children }: { selected?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="option" aria-pressed={!!selected} onClick={onClick}>{children}</button>
}

import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { IconButton } from './Button'
import { useKeyboard } from './useKeyboard'

const CLOSE_MS = 200
const SWIPE_PX = 80

type Props = {
  title: ReactNode
  sub?: ReactNode
  avatar?: ReactNode
  /** Called after the sheet has slid away. */
  onClose: () => void
  /** Makes the sheet a form, so the keyboard's "go" key submits it. */
  onSubmit?: () => void
  children?: ReactNode
}

export function Sheet({ title, sub, avatar, onClose, onSubmit, children }: Props) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const start = useRef<number | null>(null)
  const [drag, setDrag] = useState(0)
  const [closing, setClosing] = useState(false)
  const { inset } = useKeyboard()
  // Read before the page behind turns inert and drops its focus.
  const [before] = useState(() => document.activeElement as HTMLElement | null)

  function close() {
    if (closing) return
    setClosing(true)
    setTimeout(onClose, CLOSE_MS)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // The page behind is inert until this unmount is painted.
      requestAnimationFrame(() => { if (before?.isConnected && document.activeElement === document.body) before.focus({ preventScroll: true }) })
    }
  }, [before])

  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    start.current = e.clientY
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)) }
  const up = () => {
    if (start.current === null) return
    start.current = null
    if (drag > SWIPE_PX) close()
    else setDrag(0)
  }

  const head = (
    <div className="sheet-grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="sheet-handle" />
      <div className="sheet-head">
        {avatar}
        <div className="sheet-titles">
          <h2 id={titleId}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        <IconButton icon="x" label="סגירה" onClick={close} />
      </div>
    </div>
  )

  return (
    <div className={closing ? 'sheet-layer closing' : 'sheet-layer'} style={{ bottom: inset }}>
      <div className="scrim" data-testid="scrim" onClick={close} />
      <div
        ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        style={drag > 0 && !closing ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        {head}
        {onSubmit
          ? <form className="sheet-body" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit() }}>{children}</form>
          : <div className="sheet-body">{children}</div>}
      </div>
    </div>
  )
}

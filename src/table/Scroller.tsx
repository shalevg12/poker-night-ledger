import { useEffect, useRef } from 'react'
import type { MyTable } from '../data/tables'
import { dayLabel } from '../domain/time'

/** The tables this phone opened or joined: newest at the physical left, the one on screen in gold. */
export function Scroller({ tables, activeId, onOpen }: { tables: MyTable[]; activeId: string; onOpen: (t: MyTable) => void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => { active.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [activeId])
  return (
    <nav className="scroller" aria-label="השולחנות שלי" dir="ltr">
      {tables.map((t) => {
        const on = t.id === activeId
        const day = dayLabel(t.createdAt)
        return (
          <button key={t.id} ref={on ? active : undefined} type="button" className={`token ${on ? 'active' : ''} ${t.status === 'closed' ? 'closed' : ''}`}
            aria-current={on ? 'true' : undefined} aria-label={`פרטי השולחן ${t.name}, ${day}`} onClick={() => onOpen(t)}>
            <span>{day}</span>
          </button>
        )
      })}
    </nav>
  )
}

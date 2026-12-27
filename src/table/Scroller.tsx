import { useEffect, useRef } from 'react'
import type { MyTable } from '../data/tables'
import { Icon } from '../ui/Icon'

/** The active tables this phone opened or joined, by name: newest at the physical left, the one on screen in gold. Ended ones live in the leaderboard. */
export function Scroller({ tables, activeId, onOpen, onLeaderboard }: {
  tables: MyTable[]
  activeId: string
  onOpen: (t: MyTable) => void
  onLeaderboard: () => void
}) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => { active.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [activeId])
  return (
    <nav className="scroller" aria-label="השולחנות שלי" dir="ltr">
      <button type="button" className="token leaderboard" aria-label="טבלת הדירוג" onClick={onLeaderboard}><span><Icon name="crown" /></span></button>
      {tables.filter((t) => t.status !== 'closed').map((t) => {
        const on = t.id === activeId
        return (
          <button key={t.id} ref={on ? active : undefined} type="button" className={on ? 'token active' : 'token'}
            aria-current={on ? 'true' : undefined} aria-label={`פרטי השולחן ${t.name}`} onClick={() => onOpen(t)}>
            <span><bdi>{t.name}</bdi></span>
          </button>
        )
      })}
    </nav>
  )
}

import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useActiveTables } from '../data/activeTables'
import type { Night } from '../data/api'
import { isActive } from '../domain/time'
import { Icon } from '../ui/Icon'

/**
 * Everyone's active tables, by name: newest at the physical left, the one on screen in gold.
 * Ended ones live in the leaderboard, behind the crown.
 */
export function Scroller({ current, onCurrent, leaderboard, onNew, inline, watch }: {
  /** The night on screen: shown as it is here, without waiting for the list. */
  current?: Night
  onCurrent?: () => void
  /** The crown. Left out where the page has another way there. `from` is the table to come back to. */
  leaderboard?: { groupId: string; from?: string }
  /** A + that opens a new table, in the crown's place. */
  onNew?: () => void
  /** In the flow of a page, rather than over the table. */
  inline?: boolean
  /** Open a table as it is, without its details on top. */
  watch?: boolean
}) {
  const nav = useNavigate()
  const { nights } = useActiveTables()
  const tables = [...(nights ?? []).filter((n) => n.id !== current?.id), ...(current ? [current] : [])]
    .filter((n) => isActive(n))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const active = useRef<HTMLButtonElement>(null)
  const activeId = current?.id
  useEffect(() => { active.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [activeId])
  if (!leaderboard && !onNew && tables.length === 0) return null
  return (
    <nav className={inline ? 'scroller inline' : 'scroller'} aria-label="שולחנות פעילים" dir="ltr">
      {onNew && <button type="button" className="token round" aria-label="פתיחת שולחן חדש" onClick={onNew}><span><Icon name="plus-gold" /></span></button>}
      {leaderboard && (
        <button type="button" className="token round" aria-label="טבלת הדירוג"
          onClick={() => nav(`/g/${leaderboard.groupId}/leaderboard`, { state: { from: leaderboard.from } })}><span><Icon name="crown" /></span></button>
      )}
      {tables.map((t) => {
        const on = t.id === activeId
        return (
          <button key={t.id} ref={on ? active : undefined} type="button" className={on ? 'token active' : 'token'}
            aria-current={on ? 'true' : undefined} aria-label={`פרטי השולחן ${t.name}`}
            onClick={() => (on ? onCurrent?.() : nav(`/n/${t.id}`, watch ? undefined : { state: { details: true } }))}>
            <span><bdi>{t.name}</bdi></span>
          </button>
        )
      })}
    </nav>
  )
}

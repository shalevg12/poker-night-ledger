import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { setCount, setNightStatus } from '../data/api'
import { forgetActiveTables } from '../data/activeTables'
import { errorCode } from '../data/errors'
import { useNight } from '../data/useNight'
import { countStatus } from '../domain/count'
import { chipsToAgorot, formatChips } from '../domain/money'
import { peopleOf } from '../table/people'
import { Scroller } from '../table/Scroller'
import { FeltMessage, initial, LoadingScene, NO_SEATS, Scene } from '../table/Scene'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { DimScreen } from '../ui/DimScreen'
import { Money } from '../ui/Money'
import { Toast } from '../ui/Toast'
import { useKeyboard } from '../ui/useKeyboard'
import { OfflineScene } from './LiveTable'

export function Count() {
  const { nightId = '' } = useParams()
  const nav = useNavigate()
  const { night, players, seats, buyIns, counts, cashOuts, isHost, bankChips, loading, error, offline, reload } = useNight(nightId)
  const [values, setValues] = useState<Record<string, string>>({})
  const [focused, setFocused] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const keyboard = useKeyboard()
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  /** Typed but not yet confirmed by the server. */
  const pending = useRef<Record<string, number>>({})

  // Seed from server counts for fields the host hasn't touched locally.
  useEffect(() => {
    if (!isHost) return
    setValues((v) => {
      const next = { ...v }
      for (const c of counts) if (next[c.player_id] === undefined) next[c.player_id] = String(c.chips)
      return next
    })
  }, [counts, isHost])

  useEffect(() => {
    if (night?.status === 'closed') nav(`/n/${nightId}/settle`, { replace: true })
    if (night?.status === 'open') nav(`/n/${nightId}`, { replace: true })
  }, [night?.status, nightId, nav])

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  // Back online: send what couldn't be saved.
  useEffect(() => {
    if (offline) return
    for (const [id, chips] of Object.entries(pending.current)) {
      setCount(nightId, id, chips).then(() => { if (pending.current[id] === chips) delete pending.current[id] }).catch(() => { /* sent again on close */ })
    }
  }, [offline, nightId])

  // Keep the row being typed in view once the keyboard has shrunk the list.
  useEffect(() => {
    if (keyboard.open) document.activeElement?.closest('.count-row')?.scrollIntoView?.({ block: 'center' })
  }, [keyboard.open, focused])

  if (loading) return <LoadingScene />
  if (error) return <main className="table-screen"><Scene seats={NO_SEATS}><FeltMessage title="השולחן לא נמצא">בקשו מהמנהל לשלוח את הקישור שוב</FeltMessage></Scene></main>
  if (!night) return <OfflineScene onRetry={reload} />

  const ratio = night.ratio
  // The admin sees what they typed; everyone else sees the live counts.
  const valueOf = (id: string) => (isHost ? values[id] ?? '' : String(counts.find((c) => c.player_id === id)?.chips ?? ''))
  // Only players at the table who bought in (or already have chips) take part in the count.
  const rows = peopleOf({ players, seats, buyIns }).filter((p) => !p.seat.left_at).filter((p) => p.buyIns.length > 0 || valueOf(p.player.id) !== '')
  const record: Record<string, number | null> = {}
  for (const { player } of rows) record[player.id] = valueOf(player.id) === '' ? null : Number(valueOf(player.id))
  const st = countStatus(bankChips, record)

  function save(id: string) {
    clearTimeout(timers.current[id])
    const chips = pending.current[id]
    return setCount(nightId, id, chips).then(() => {
      if (pending.current[id] === chips) delete pending.current[id]
    })
  }

  function fail(e: unknown) {
    const code = errorCode(e)
    setErr(code === 'unbalanced' ? 'הספירה בשרת לא מאוזנת. בדקו את המספרים ונסו שוב'
      : code === 'network' ? 'אין חיבור. המספר האחרון עוד לא נשמר'
      : code === 'forbidden' ? 'אין לטלפון הזה הרשאה לפעולה'
      : 'הפעולה לא נשמרה. נסו שוב')
    void reload()
  }

  function onChange(id: string, raw: string) {
    // Nine digits is the most the database column holds.
    const digits = raw.replace(/\D/g, '').slice(0, 9)
    setValues((v) => ({ ...v, [id]: digits }))
    setErr('')
    clearTimeout(timers.current[id])
    delete pending.current[id]
    if (digits === '') return
    pending.current[id] = Number(digits)
    timers.current[id] = setTimeout(() => { save(id).catch(fail) }, 400)
  }

  async function write(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setErr('')
    try {
      // The server must have the final numbers, including any whose save failed earlier.
      for (const id of Object.keys(pending.current)) await save(id)
      await action()
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }

  const finish = () => {
    if (!st.balanced) return
    void write(async () => {
      await setNightStatus(nightId, 'closed')
      forgetActiveTables()
      nav(`/n/${nightId}/settle`, { replace: true })
    })
  }
  const reopen = () => write(async () => {
    await setNightStatus(nightId, 'open')
    nav(`/n/${nightId}`, { replace: true })
  })

  const missing = st.missingPlayers.map((id) => rows.find((r) => r.player.id === id)!.player.name)
  const over = st.diff > 0
  const color = st.balanced ? 'win' : over ? 'over' : ''
  const difference = over ? `יש ${formatChips(st.diff)} ז׳יטונים יותר מדי` : st.diff < 0 ? `חסרים ${formatChips(-st.diff)} ז׳יטונים` : ''
  const waiting = missing.length === 1 ? `נשאר לספור את ${missing[0]}` : `נשארו ${missing.length} שחקנים לספור`
  const message = st.balanced ? 'מאוזן. כל הז׳יטונים נספרו'
    : missing.length === 0 ? `${difference}. ספרו שוב לפני שסוגרים`
    : isHost && difference ? `${waiting}. ${difference}`
    : waiting
  const gone = cashOuts.filter((c) => c.chips > 0)
  const goneIds = [...new Set(gone.map((c) => c.player_id))]
  const goneChips = formatChips(gone.reduce((t, c) => t + c.chips, 0))
  const pct = st.expected > 0 ? Math.min(100, (st.counted / st.expected) * 100) : st.balanced ? 100 : 0

  return (
    <DimScreen pinned dock={isHost && !keyboard.open && (
      <Button icon={st.balanced ? 'check' : undefined} disabled={!st.balanced || offline} loading={busy} onClick={finish}>סגירת הערב</Button>
    )}>
      {!keyboard.open && <Scroller inline current={night} leaderboard={{ groupId: night.group_id, from: nightId }} />}
      <header className="dim-head">
        <div className="grow">
          <h1>{isHost ? 'ספירת ז׳יטונים' : 'סופרים ז׳יטונים'}</h1>
          <p>{isHost ? 'כמה נשאר לכל אחד' : 'המנהל סופר, זה מתעדכן לבד'}</p>
        </div>
        {isHost && <Button kind="ghost" className="compact" disabled={busy || offline} onClick={reopen}>חזרה למשחק</Button>}
      </header>

      <section className="count-status" aria-label="מצב הספירה">
        <div className="count-numbers">
          <span className="count-total" data-testid="counted">{formatChips(st.counted)}</span>
          <span className="small muted">מתוך {formatChips(st.expected)}</span>
        </div>
        <div className="progress"><div className={color} style={{ width: `${pct}%` }} /></div>
        <div className={`small strong ${st.balanced ? 'win' : ''}`} role="status">{message}</div>
        {goneIds.length > 0 && (
          <div className="small muted">
            {goneIds.length === 1 ? <>עוד {goneChips} ז׳יטונים יצאו עם <bdi>{players.find((p) => p.id === goneIds[0])?.name}</bdi></> : <>עוד {goneChips} ז׳יטונים יצאו עם {goneIds.length} שחקנים שקמו</>}
          </div>
        )}
      </section>

      <ul className="count-rows">
        {rows.map(({ player }) => {
          const v = valueOf(player.id)
          const typing = focused === player.id
          return (
            <li key={player.id} className={typing ? 'card-row count-row typing' : 'card-row count-row'}>
              <Avatar initial={initial(player.name)} colorIndex={player.color_index} size={40} />
              <div className="grow">
                <bdi className="strong ellipsis">{player.name}</bdi>
                {typing ? <div className="small muted">מקלידים עכשיו</div>
                  : v !== '' ? <div className="small win">נספר, שווה <Money agorot={chipsToAgorot(Number(v), ratio)} /></div>
                  : <div className="small muted">עוד לא נספר</div>}
              </div>
              {isHost ? (
                <input
                  className="count-input" aria-label={`ז׳יטונים של ${player.name}`} inputMode="numeric" autoComplete="off" placeholder="–"
                  disabled={offline && !typing}
                  value={typing || v === '' ? v : formatChips(Number(v))}
                  onFocus={() => setFocused(player.id)} onBlur={() => setFocused(null)}
                  onChange={(e) => onChange(player.id, e.target.value)}
                />
              ) : <span className={v === '' ? 'count-input muted' : 'count-input'}>{v === '' ? '–' : formatChips(Number(v))}</span>}
            </li>
          )
        })}
      </ul>
      {offline ? <Toast kind="offline">אין חיבור. מה שמוצג עלול להיות ישן</Toast> : err && <Toast kind="error">{err}</Toast>}
    </DimScreen>
  )
}

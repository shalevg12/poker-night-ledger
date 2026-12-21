import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { setCount, setNightStatus } from '../data/api'
import { useNight } from '../data/useNight'
import { countStatus } from '../domain/count'
import { formatChips } from '../domain/money'
import { ActionDock } from '../ui/ActionDock'
import { Avatar } from '../ui/Avatar'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { ScreenBg } from '../ui/ScreenBg'

export function Count() {
  const { nightId = '' } = useParams()
  const nav = useNavigate()
  const { night, players, buyIns, counts, isHost, bankChips, loading } = useNight(nightId)
  const [values, setValues] = useState<Record<string, string>>({})
  const [focused, setFocused] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const pending = useRef<Record<string, number>>({})

  // Seed from server counts for fields the host hasn't touched locally.
  useEffect(() => {
    setValues((v) => {
      const next = { ...v }
      for (const c of counts) if (next[c.player_id] === undefined) next[c.player_id] = String(c.chips)
      return next
    })
  }, [counts])

  useEffect(() => {
    if (night?.status === 'closed') nav(`/n/${nightId}/settle`, { replace: true })
  }, [night?.status, nightId, nav])

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  if (loading || !night) return <main style={{ padding: 24 }}>טוען…</main>

  // Only players who bought in (or already have chips) take part in the count.
  const rows = players.filter((p) => buyIns.some((b) => b.player_id === p.id) || counts.some((c) => c.player_id === p.id) || (values[p.id] ?? '') !== '')
  const record: Record<string, number | null> = {}
  for (const p of rows) {
    const v = values[p.id]
    record[p.id] = v === undefined || v === '' ? null : Number(v)
  }
  const st = countStatus(bankChips, record)

  function onChange(id: string, raw: string) {
    const digits = raw.replace(/\D/g, '')
    setValues((v) => ({ ...v, [id]: digits }))
    clearTimeout(timers.current[id])
    delete pending.current[id]
    if (digits === '') return
    pending.current[id] = Number(digits)
    timers.current[id] = setTimeout(() => {
      delete pending.current[id]
      setCount(nightId, id, Number(digits)).catch((e: Error) => setErr(e.message))
    }, 400)
  }

  async function finish() {
    if (!st.balanced) return
    try {
      // flush any debounced writes so the server sees the final numbers
      for (const [id, chips] of Object.entries(pending.current)) {
        clearTimeout(timers.current[id])
        await setCount(nightId, id, chips)
      }
      pending.current = {}
      await setNightStatus(nightId, 'closed')
      nav(`/n/${nightId}/settle`)
    } catch (e) {
      setErr((e as Error).message === 'unbalanced' ? 'הספירה לא מאוזנת בשרת' : (e as Error).message)
    }
  }

  const message = st.missingPlayers.length > 0
    ? 'ממתינים לספירה של כל השחקנים'
    : st.balanced
      ? 'מאוזן ✓'
      : st.diff < 0
        ? `חסרים ${formatChips(-st.diff)} זיטונים — ספרו שוב לפני שסוגרים`
        : `יש ${formatChips(st.diff)} זיטונים יותר מדי`
  const pct = Math.min(100, bankChips === 0 ? 0 : (st.counted / bankChips) * 100)
  const color = st.balanced ? 'var(--win)' : st.diff > 0 ? 'var(--loss)' : 'var(--gold-solid)'

  return (
    <main style={{ padding: 20, paddingBottom: 120, maxWidth: 420, margin: '0 auto' }}>
      <ScreenBg variant="dim" />
      <h1 style={{ fontFamily: 'var(--font-display)', margin: '8px 0 14px' }}>ספירת זיטונים</h1>
      <GlassPanel style={{ padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 30, fontFamily: 'var(--font-display)', fontWeight: 900 }} dir="ltr">{`${formatChips(st.counted)} / ${formatChips(st.expected)}`}</div>
        <div style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.12)', margin: '10px 0' }}>
          <div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: color }} />
        </div>
        <div style={{ color }}>{message}</div>
      </GlassPanel>

      <div style={{ display: 'grid', gap: 10 }}>
        {rows.map((p) => {
          const has = (values[p.id] ?? '') !== ''
          return (
            <GlassPanel key={p.id} style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
              <Avatar initial={p.name[0]} colorIndex={p.color_index} size={40} />
              <div style={{ flex: 1 }}>
                <div>{p.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{focused === p.id ? 'מזין עכשיו…' : has ? 'נספר ✓' : 'ממתין'}</div>
              </div>
              <input
                aria-label={`זיטונים של ${p.name}`}
                inputMode="numeric"
                disabled={!isHost}
                value={values[p.id] ?? ''}
                onFocus={() => setFocused(p.id)}
                onBlur={() => setFocused(null)}
                onChange={(e) => onChange(p.id, e.target.value)}
                style={{ width: 90, textAlign: 'center', fontSize: 18 }}
              />
            </GlassPanel>
          )
        })}
      </div>
      {err && <p role="alert" style={{ color: 'var(--loss)' }}>{err}</p>}

      <ActionDock>
        {isHost ? <GoldButton disabled={!st.balanced} onClick={finish}>סיים ספירה</GoldButton> : <span style={{ color: 'var(--muted)' }}>המארח סופר…</span>}
      </ActionDock>
    </main>
  )
}

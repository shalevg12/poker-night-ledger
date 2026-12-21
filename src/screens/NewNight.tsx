import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { addPlayer, claimHost, createNight, loadGroup, type Player } from '../data/api'
import { hostToken, myGroups } from '../data/hostToken'
import { nextOccurrence } from '../domain/time'
import { Avatar } from '../ui/Avatar'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { ScreenBg } from '../ui/ScreenBg'

const RATIOS = [100, 20, 10, 5]

export async function shareLink(url: string, title: string) {
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ url, title }); return } catch { /* cancelled: fall through to copy */ }
  }
  await navigator.clipboard?.writeText(url)
}

export function NewNight() {
  const { groupId = '' } = useParams()
  const nav = useNavigate()
  const [groupName, setGroupName] = useState('')
  const [players, setPlayers] = useState<Player[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [name, setName] = useState('ערב פוקר')
  const [ratio, setRatio] = useState(10)
  const [buyin, setBuyin] = useState('50')
  const [endTime, setEndTime] = useState('01:00')
  const [newPlayer, setNewPlayer] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [isHost, setIsHost] = useState(!!hostToken.get(groupId))
  const [code, setCode] = useState('')

  useEffect(() => {
    loadGroup(groupId).then((d) => {
      setGroupName(d.group.name)
      setPlayers(d.players)
      setSelected(new Set(d.players.map((p) => p.id)))
      myGroups.add({ id: groupId, name: d.group.name })
    }).catch((e: Error) => setError(e.message))
  }, [groupId])

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id); else n.add(id)
      return n
    })

  const buyinNum = Number(buyin)
  const valid = selected.size >= 2 && buyinNum > 0 && name.trim().length > 0

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    setError('')
    try {
      const id = await createNight({
        groupId,
        name: name.trim(),
        ratio,
        defaultBuyinAgorot: Math.round(buyinNum * 100),
        endsAt: nextOccurrence(endTime),
        playerIds: [...selected],
      })
      await shareLink(`${location.origin}/n/${id}`, name)
      nav(`/n/${id}`)
    } catch (e) {
      setError((e as Error).message === 'forbidden' ? 'אין הרשאת מארח במכשיר הזה' : (e as Error).message)
      setBusy(false)
    }
  }

  async function addNew() {
    const nm = (newPlayer ?? '').trim()
    if (!nm) { setNewPlayer(null); return }
    try {
      const id = await addPlayer(groupId, nm)
      setPlayers((p) => [...p, { id, group_id: groupId, name: nm, color_index: p.length }])
      setSelected((s) => new Set(s).add(id))
      setNewPlayer(null)
    } catch (e) { setError((e as Error).message) }
  }

  async function reclaim() {
    try { await claimHost(groupId, code.trim()); setIsHost(true); setError('') }
    catch { setError('קוד שחזור שגוי') }
  }

  return (
    <main style={{ padding: 20, paddingBottom: 120, maxWidth: 420, margin: '0 auto' }}>
      <ScreenBg variant="dim" />
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 30, margin: '8px 0 4px' }}>ערב חדש</h1>
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>{groupName}</p>

      {!isHost && (
        <GlassPanel style={{ padding: 14, marginBottom: 14 }}>
          <div style={{ marginBottom: 8 }}>צפייה בלבד. הזינו קוד שחזור בן 6 ספרות כדי לנהל:</div>
          <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} aria-label="קוד שחזור" />
          <button type="button" onClick={reclaim}>שחזר הרשאה</button>
        </GlassPanel>
      )}

      <GlassPanel style={{ padding: 16, display: 'grid', gap: 16 }}>
        <label>שם הערב
          <input value={name} onChange={(e) => setName(e.target.value)} style={{ display: 'block', width: '100%' }} />
        </label>

        <div>
          <div>יחס זיטונים</div>
          <div style={{ display: 'flex', gap: 8, margin: '8px 0' }}>
            {RATIOS.map((r) => (
              <button key={r} type="button" aria-pressed={ratio === r} onClick={() => setRatio(r)}
                style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid var(--gold-solid)', color: 'var(--text)', background: ratio === r ? 'rgba(224,182,90,.35)' : 'transparent' }}>
                ×{r}
              </button>
            ))}
          </div>
          <div style={{ color: 'var(--muted)' }}>{`1 ₪ = ${ratio} זיטונים`}</div>
        </div>

        <label>כניסה רגילה (₪)
          <input inputMode="numeric" value={buyin} onChange={(e) => setBuyin(e.target.value.replace(/\D/g, ''))} style={{ display: 'block', width: '100%' }} />
        </label>

        <label>שעת סיום
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} style={{ display: 'block' }} />
        </label>

        <div>
          <div style={{ marginBottom: 8 }}>מי משחק</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {players.map((p) => (
              <button key={p.id} type="button" aria-pressed={selected.has(p.id)} onClick={() => toggle(p.id)}
                style={{ background: 'none', border: 0, color: 'var(--text)', opacity: selected.has(p.id) ? 1 : 0.4, display: 'grid', justifyItems: 'center', gap: 4 }}>
                <Avatar initial={p.name[0]} colorIndex={p.color_index} size={48} glow={selected.has(p.id)} />
                <span>{p.name}</span>
              </button>
            ))}
            {isHost && newPlayer === null && (
              <button type="button" onClick={() => setNewPlayer('')} style={{ border: '1px dashed var(--muted)', color: 'var(--muted)', background: 'none', borderRadius: 24, padding: '0 14px' }}>+ חבר</button>
            )}
            {newPlayer !== null && (
              <span><input autoFocus value={newPlayer} onChange={(e) => setNewPlayer(e.target.value)} aria-label="שם חבר" /><button type="button" onClick={addNew}>הוסף</button></span>
            )}
          </div>
        </div>
      </GlassPanel>

      {error && <p role="alert" style={{ color: 'var(--loss)' }}>{error}</p>}
      <div style={{ marginTop: 18 }}>
        <GoldButton disabled={!valid || busy || !isHost} onClick={submit}>פתח ערב ושלח קישור</GoldButton>
      </div>
    </main>
  )
}

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createGroup } from '../data/api'
import { myGroups } from '../data/hostToken'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { ScreenBg } from '../ui/ScreenBg'

export function Start() {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [names, setNames] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ groupId: string; code: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const list = names.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  const valid = name.trim().length > 0 && list.length >= 2

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    try {
      const r = await createGroup(name.trim(), list)
      myGroups.add({ id: r.groupId, name: name.trim() })
      setCreated({ groupId: r.groupId, code: r.recoveryCode })
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }

  if (created) {
    return (
      <main style={{ padding: 20, maxWidth: 420, margin: '0 auto' }}>
        <ScreenBg variant="dim" />
        <GlassPanel style={{ padding: 20, textAlign: 'center' }}>
          <h2>קוד שחזור למארח</h2>
          <p style={{ color: 'var(--muted)' }}>שמרו אותו. הוא מוצג פעם אחת בלבד ומאפשר לשחזר הרשאת מארח אם המכשיר יתאפס.</p>
          <div style={{ fontSize: 40, letterSpacing: 6, fontFamily: 'var(--font-display)' }} dir="ltr">{created.code}</div>
          <button type="button" onClick={async () => { await navigator.clipboard?.writeText(created.code); setCopied(true) }}>
            {copied ? 'הועתק ✓' : 'העתק'}
          </button>
          <div style={{ marginTop: 16 }}>
            <GoldButton onClick={() => nav(`/g/${created.groupId}/new`)}>המשך</GoldButton>
          </div>
        </GlassPanel>
      </main>
    )
  }

  return (
    <main style={{ padding: 20, maxWidth: 420, margin: '0 auto' }}>
      <ScreenBg variant="dim" />
      <h1 style={{ fontFamily: 'var(--font-display)' }}>ערב פוקר</h1>
      <GlassPanel style={{ padding: 16, display: 'grid', gap: 12 }}>
        <label>שם החבורה
          <input value={name} onChange={(e) => setName(e.target.value)} style={{ display: 'block', width: '100%' }} />
        </label>
        <label>שחקנים (שורה לכל שחקן)
          <textarea rows={5} value={names} onChange={(e) => setNames(e.target.value)} style={{ display: 'block', width: '100%' }} />
        </label>
        {error && <p role="alert" style={{ color: 'var(--loss)' }}>{error}</p>}
        <GoldButton disabled={!valid || busy} onClick={submit}>צור חבורה</GoldButton>
      </GlassPanel>
      {myGroups.list().length > 0 && (
        <GlassPanel style={{ padding: 16, marginTop: 16 }}>
          <div style={{ marginBottom: 8, color: 'var(--muted)' }}>החבורות שלי</div>
          {myGroups.list().map((g) => (
            <div key={g.id}><Link to={`/g/${g.id}/leaderboard`} style={{ color: 'var(--text)' }}>{g.name}</Link></div>
          ))}
        </GlassPanel>
      )}
    </main>
  )
}

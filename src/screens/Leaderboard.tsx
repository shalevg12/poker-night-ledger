import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { loadGroupHistory, type GroupHistory } from '../data/api'
import { hostToken } from '../data/hostToken'
import { computeResults, cumulativeStandings, type Standing } from '../domain/settlement'
import { ActionDock } from '../ui/ActionDock'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { Money } from '../ui/Money'
import { ScreenBg } from '../ui/ScreenBg'

const BLOCK = { 1: { h: 110, bg: 'linear-gradient(#FFE7A3,#A97A26)' }, 2: { h: 80, bg: 'linear-gradient(#E8ECEF,#8A949C)' }, 3: { h: 60, bg: 'linear-gradient(#E3A56B,#8A5326)' } } as const

export function Leaderboard() {
  const { groupId = '' } = useParams()
  const nav = useNavigate()
  const cameFromApp = useLocation().key !== 'default'
  const [h, setH] = useState<GroupHistory | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'players' | 'nights'>('players')
  const isHost = !!hostToken.get(groupId)

  useEffect(() => {
    loadGroupHistory(groupId).then(setH).catch((e: Error) => setError(e.message))
  }, [groupId])

  const { standings, closedNights } = useMemo(() => {
    if (!h) return { standings: [] as Standing[], closedNights: [] }
    const closed = h.nights.filter((n) => n.status === 'closed')
    const perNight = closed.map((n) =>
      computeResults(
        n.ratio,
        h.players.map((p) => ({ id: p.id, name: p.name })),
        h.buyIns.filter((b) => b.night_id === n.id).map((b) => ({ playerId: b.player_id, agorot: b.agorot })),
        Object.fromEntries(h.counts.filter((c) => c.night_id === n.id).map((c) => [c.player_id, c.chips])),
      ),
    )
    return { standings: cumulativeStandings(perNight), closedNights: closed }
  }, [h])

  if (error) return <main style={{ padding: 24 }}>{error}</main>
  if (!h) return <main style={{ padding: 24 }}>טוען…</main>

  const colorOf = (id: string) => h.players.find((p) => p.id === id)?.color_index ?? 0
  const top3 = standings.slice(0, 3)
  // DOM order in an RTL row: 2nd (right), 1st (center), 3rd (left).
  const podium = ([2, 1, 3] as const).filter((place) => top3[place - 1]).map((place) => ({ place, s: top3[place - 1] }))
  const rest = standings.slice(3)

  return (
    <main style={{ padding: 20, paddingBottom: 120, maxWidth: 420, margin: '0 auto' }}>
      <ScreenBg variant="dim" />
      <h1 style={{ fontFamily: 'var(--font-display)', margin: '8px 0' }}>{h.group.name}</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['players', 'nights'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid var(--gold-solid)', color: 'var(--text)', background: tab === t ? 'rgba(224,182,90,.35)' : 'transparent' }}>
            {t === 'players' ? 'שחקנים' : 'ערבים'}
          </button>
        ))}
      </div>

      {tab === 'players' ? (
        <>
          <div data-testid="podium" dir="rtl" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
            {podium.map(({ place, s }) => (
              <div key={s.playerId} data-testid="podium-place" data-place={place} style={{ flex: 1, textAlign: 'center' }}>
                <Avatar initial={s.name[0]} colorIndex={colorOf(s.playerId)} size={place === 1 ? 56 : 44} glow={place === 1} />
                <div>{s.name}</div>
                <div style={{ color: s.net >= 0 ? 'var(--win)' : 'var(--loss)', fontWeight: 700 }}><Money agorot={s.net} signed /></div>
                <div style={{ height: BLOCK[place].h, background: BLOCK[place].bg, borderRadius: '10px 10px 0 0', marginTop: 6, color: '#2a1c05', fontWeight: 900, fontSize: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{place}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {rest.map((s, i) => (
              <GlassPanel key={s.playerId} style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 24, color: 'var(--muted)' }}>{i + 4}</span>
                <Avatar initial={s.name[0]} colorIndex={colorOf(s.playerId)} size={32} />
                <span style={{ flex: 1 }}>{s.name}</span>
                <span style={{ color: s.net >= 0 ? 'var(--win)' : 'var(--loss)' }}><Money agorot={s.net} signed /></span>
              </GlassPanel>
            ))}
          </div>
        </>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {closedNights.length === 0 && <GlassPanel style={{ padding: 12 }}>עוד אין ערבים סגורים</GlassPanel>}
          {closedNights.map((n) => (
            <Link key={n.id} to={`/n/${n.id}/settle`} style={{ color: 'var(--text)', textDecoration: 'none' }}>
              <GlassPanel style={{ padding: 12, display: 'flex', justifyContent: 'space-between' }}>
                <span>{n.name}</span>
                <span style={{ color: 'var(--muted)' }}>{new Date(n.created_at).toLocaleDateString('he-IL')}</span>
              </GlassPanel>
            </Link>
          ))}
        </div>
      )}

      {!isHost && <p style={{ textAlign: 'center' }}><Link to={`/g/${groupId}/new`} style={{ color: 'var(--muted)', display: 'inline-block', padding: 12 }}>יש לי קוד שחזור למנהל</Link></p>}

      <ActionDock>
        {isHost && <GoldButton onClick={() => nav(`/g/${groupId}/new`)}>+ ערב חדש</GoldButton>}
        <Button kind="ghost" onClick={() => (cameFromApp ? nav(-1) : nav('/'))}>חזרה</Button>
      </ActionDock>
    </main>
  )
}

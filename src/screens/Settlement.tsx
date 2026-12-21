import { useEffect, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useNight } from '../data/useNight'
import { formatShekels } from '../domain/money'
import { computeResults, minimizeTransfers, shareText } from '../domain/settlement'
import { ActionDock } from '../ui/ActionDock'
import { Avatar } from '../ui/Avatar'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { ScreenBg } from '../ui/ScreenBg'

export function Settlement() {
  const { nightId = '' } = useParams()
  const nav = useNavigate()
  const { night, players, buyIns, counts, loading } = useNight(nightId)

  useEffect(() => {
    if (!night) return
    if (night.status === 'open') nav(`/n/${nightId}`, { replace: true })
    if (night.status === 'counting') nav(`/n/${nightId}/count`, { replace: true })
  }, [night, nightId, nav])

  const data = useMemo(() => {
    if (!night) return null
    const countMap: Record<string, number> = {}
    for (const c of counts) countMap[c.player_id] = c.chips
    const results = computeResults(night.ratio, players.map((p) => ({ id: p.id, name: p.name })), buyIns.map((b) => ({ playerId: b.player_id, agorot: b.agorot })), countMap)
    const transfers = minimizeTransfers(results)
    const dateLabel = new Date(night.created_at).toLocaleDateString('he-IL')
    return { results, transfers, text: shareText(night.name, dateLabel, results, transfers) }
  }, [night, players, buyIns, counts])

  if (loading || !night || !data) return <main style={{ padding: 24 }}>טוען…</main>
  const { results, transfers, text } = data
  const top = results.length ? results[0].net : 0
  const winners = results.filter((r) => r.net === top && top > 0)
  const nameOf = (id: string) => players.find((p) => p.id === id)
  const headline = winners.length === 0 ? 'ערב מאוזן' : winners.length === 1 ? `${winners[0].name} לוקח את הערב` : `${winners.map((w) => w.name).join(' ו')} לוקחים את הערב`

  return (
    <main style={{ padding: 20, paddingBottom: 120, maxWidth: 420, margin: '0 auto' }}>
      <ScreenBg variant="dim" />
      <GlassPanel style={{ padding: 20, textAlign: 'center', marginBottom: 14 }}>
        {winners.length > 0 && <div style={{ fontSize: 28 }}>👑</div>}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '6px 0' }}>
          {winners.map((w) => <Avatar key={w.playerId} initial={w.name[0]} colorIndex={nameOf(w.playerId)?.color_index ?? 0} size={64} glow />)}
        </div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 900 }}>{headline}</div>
        {winners.length > 0 && <div style={{ color: 'var(--win)', fontSize: 28, fontWeight: 800 }}>{formatShekels(top, { signed: true })}</div>}
      </GlassPanel>

      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: '1fr 1fr', marginBottom: 14 }}>
        {results.map((r) => (
          <GlassPanel key={r.playerId} data-testid="result" style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Avatar initial={r.name[0]} colorIndex={nameOf(r.playerId)?.color_index ?? 0} size={30} />
            <div style={{ flex: 1 }}>{r.name}</div>
            <div style={{ color: r.net >= 0 ? 'var(--win)' : 'var(--loss)', fontWeight: 700 }}>{formatShekels(r.net, { signed: true })}</div>
          </GlassPanel>
        ))}
      </div>

      <div style={{ color: 'var(--muted)', margin: '0 0 8px' }}>מי משלם למי</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {transfers.length === 0 && <GlassPanel style={{ padding: 12 }}>אין העברות</GlassPanel>}
        {transfers.map((t, i) => (
          <GlassPanel key={i} data-testid="transfer" style={{ padding: 12, display: 'flex', justifyContent: 'space-between' }}>
            <span>{`${nameOf(t.from)?.name} ← ${nameOf(t.to)?.name}`}</span>
            <strong>{formatShekels(t.amount)}</strong>
          </GlassPanel>
        ))}
      </div>

      <ActionDock>
        <a className="gold-btn" style={{ textDecoration: 'none' }} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">שתף בוואטסאפ</a>
        <GoldButton onClick={() => nav(`/g/${night.group_id}/leaderboard`)}>סגור ערב</GoldButton>
      </ActionDock>
    </main>
  )
}

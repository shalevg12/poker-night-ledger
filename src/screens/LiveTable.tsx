import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { addBuyIn, setNightStatus } from '../data/api'
import { useNight } from '../data/useNight'
import { chipsToAgorot, formatChips, formatShekels } from '../domain/money'
import { countdownLabel } from '../domain/time'
import { ActionDock } from '../ui/ActionDock'
import { Avatar } from '../ui/Avatar'
import { ChipStack } from '../ui/ChipStack'
import { GlassPanel } from '../ui/GlassPanel'
import { GoldButton } from '../ui/GoldButton'
import { ScreenBg } from '../ui/ScreenBg'

/** Seat positions (percent) around the oval; first seat at the bottom, going around. */
export function seatPosition(i: number, n: number) {
  const a = Math.PI / 2 + (2 * Math.PI * i) / n
  return { left: `${50 + 38 * Math.cos(a)}%`, top: `${48 + 34 * Math.sin(a)}%` }
}

export function LiveTable() {
  const { nightId = '' } = useParams()
  const nav = useNavigate()
  const { night, players, buyIns, isHost, bankAgorot, bankChips, lastBuyIn, loading, error } = useNight(nightId)
  const [now, setNow] = useState(() => new Date())
  const [sheet, setSheet] = useState(false)
  const [pick, setPick] = useState<string>('')
  const [amount, setAmount] = useState('')
  const [toast, setToast] = useState<{ name: string; agorot: number; playerId: string } | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!night) return
    if (night.status === 'counting') nav(`/n/${nightId}/count`, { replace: true })
    if (night.status === 'closed') nav(`/n/${nightId}/settle`, { replace: true })
  }, [night, nightId, nav])

  useEffect(() => {
    if (!lastBuyIn) return
    const p = players.find((x) => x.id === lastBuyIn.playerId)
    setToast({ name: p?.name ?? '', agorot: lastBuyIn.agorot, playerId: lastBuyIn.playerId })
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [lastBuyIn, players])

  if (loading) return <main style={{ padding: 24 }}>טוען…</main>
  if (error || !night) return <main style={{ padding: 24 }}>הערב לא נמצא</main>

  const ratio = night.ratio
  const chipsOf = (id: string) => (buyIns.filter((b) => b.player_id === id).reduce((s, b) => s + b.agorot, 0) * ratio) / 100
  const label = night.ends_at ? countdownLabel(new Date(night.ends_at), now) : null
  const over = !!night.ends_at && label === null

  function openSheet() {
    setPick(players[0]?.id ?? '')
    setAmount(String(night!.default_buyin_agorot / 100))
    setErr('')
    setSheet(true)
  }

  async function confirm() {
    const agorot = Math.round(Number(amount) * 100)
    if (!pick || !(agorot > 0)) return
    try {
      await addBuyIn(nightId, pick, agorot)
      setSheet(false)
    } catch (e) { setErr((e as Error).message) }
  }

  async function startCount() {
    await setNightStatus(nightId, 'counting')
    nav(`/n/${nightId}/count`)
  }

  return (
    <main style={{ position: 'relative', height: '100%', overflow: 'hidden' }}>
      <ScreenBg variant="table" />
      <header style={{ position: 'absolute', top: 16, insetInline: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <GlassPanel style={{ padding: '8px 14px' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700 }}>{night.name}</div>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>{`1 ₪ = ${ratio} זיטונים`}</div>
        </GlassPanel>
        {night.ends_at && (
          <GlassPanel style={{ padding: '8px 14px', color: over ? 'var(--loss)' : 'var(--text)' }}>
            {over ? 'הזמן נגמר' : `${label} לסיום`}
          </GlassPanel>
        )}
      </header>

      <div style={{ position: 'absolute', inset: 0 }}>
        {players.map((p, i) => (
          <div key={p.id} data-testid="seat" style={{ position: 'absolute', transform: 'translate(-50%, -50%)', textAlign: 'center', ...seatPosition(i, players.length) }}>
            <Avatar initial={p.name[0]} colorIndex={p.color_index} size={44} glow={toast?.playerId === p.id} />
            <GlassPanel style={{ padding: '2px 8px', fontSize: 12, marginTop: 4 }}>
              <div>{p.name}</div>
              <div data-testid="seat-amount" style={{ color: 'var(--gold-solid)', fontWeight: 700 }}>{formatChips(chipsOf(p.id))}</div>
            </GlassPanel>
            <ChipStack scale={0.5} />
          </div>
        ))}

        <div style={{ position: 'absolute', left: '50%', top: '48%', transform: 'translate(-50%, -50%)', textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
            <ChipStack scale={0.7} colors={['gold', 'red', 'gold', 'black', 'gold']} />
            <ChipStack scale={0.7} colors={['red', 'gold', 'red']} />
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900 }}>{formatShekels(bankAgorot)}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{`${formatChips(bankChips)} זיטונים בקופה`}</div>
        </div>
      </div>

      {toast && (
        <GlassPanel role="status" style={{ position: 'absolute', top: 84, left: '50%', transform: 'translateX(-50%)', padding: '8px 16px' }}>
          {`${toast.name} נכנס/ה ${formatShekels(toast.agorot)}`}
        </GlassPanel>
      )}

      <ActionDock>
        {isHost ? (
          <>
            <GoldButton withChips onClick={openSheet}>+ כניסה</GoldButton>
            <GoldButton onClick={startCount}>ספירה</GoldButton>
          </>
        ) : (
          <span style={{ color: 'var(--muted)' }}>צפייה חיה</span>
        )}
      </ActionDock>

      {sheet && (
        <GlassPanel role="dialog" aria-label="כניסה חדשה" style={{ position: 'absolute', insetInline: 16, bottom: 100, padding: 16, display: 'grid', gap: 10, background: 'rgba(10,22,17,.92)' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {players.map((p) => (
              <button key={p.id} type="button" aria-pressed={pick === p.id} onClick={() => setPick(p.id)}
                style={{ background: 'none', border: 0, color: 'var(--text)', opacity: pick === p.id ? 1 : 0.45 }}>
                <Avatar initial={p.name[0]} colorIndex={p.color_index} size={40} glow={pick === p.id} />
                <div>{p.name}</div>
              </button>
            ))}
          </div>
          <label>סכום (₪)
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} style={{ display: 'block', width: '100%' }} />
          </label>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>{formatChips(Math.round(Number(amount || 0) * ratio))} זיטונים · {formatShekels(chipsToAgorot(Math.round(Number(amount || 0) * ratio), ratio))}</div>
          {err && <div role="alert" style={{ color: 'var(--loss)' }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <GoldButton onClick={confirm}>אשר</GoldButton>
            <button type="button" onClick={() => setSheet(false)}>בטל</button>
          </div>
        </GlassPanel>
      )}
    </main>
  )
}

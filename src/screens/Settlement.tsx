import { Fragment, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { deleteNight } from '../data/api'
import { errorCode } from '../data/errors'
import { adminToken } from '../data/hostToken'
import { myTables, newTable } from '../data/tables'
import { useNight } from '../data/useNight'
import { chipsTaken, computeResults, minimizeTransfers, paymentsOf, shareText, type Transfer } from '../domain/settlement'
import { FeltMessage, initial, LoadingScene, NO_SEATS, Scene } from '../table/Scene'
import { Scroller } from '../table/Scroller'
import { DeleteNightSheet } from '../table/sheets'
import { Avatar } from '../ui/Avatar'
import { Button, LinkButton } from '../ui/Button'
import { DimScreen } from '../ui/DimScreen'
import { Icon } from '../ui/Icon'
import { Money } from '../ui/Money'
import { Toast } from '../ui/Toast'
import { OfflineScene, whatsapp } from './LiveTable'

export function Settlement() {
  const { nightId = '' } = useParams()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const { night, players, seats, buyIns, counts, cashOuts, loading, error, reload } = useNight(nightId)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!night) return
    myTables.put(night, { openedAt: Date.now() })
    if (night.status === 'open') nav(`/n/${nightId}`, { replace: true })
    if (night.status === 'counting') nav(`/n/${nightId}/count`, { replace: true })
  }, [night, nightId, nav])

  const data = useMemo(() => {
    if (!night) return null
    const results = computeResults(night.ratio, players.map((p) => ({ id: p.id, name: p.name })), buyIns.map((b) => ({ playerId: b.player_id, agorot: b.agorot })), chipsTaken(counts, cashOuts))
    const paid = paymentsOf(cashOuts)
    const transfers = minimizeTransfers(results, paid)
    const dateLabel = new Date(night.created_at).toLocaleDateString('he-IL')
    return { results, transfers, paid, text: shareText(night.name, dateLabel, results, transfers, paid) }
  }, [night, players, buyIns, counts, cashOuts])

  if (loading) return <LoadingScene />
  if (error) return <main className="table-screen"><Scene seats={NO_SEATS}><FeltMessage title="השולחן לא נמצא">בקשו מהמנהל לשלוח את הקישור שוב</FeltMessage></Scene></main>
  if (!night || !data) return <OfflineScene onRetry={reload} />
  if (night.status !== 'closed') return <LoadingScene />

  const { results, transfers, paid, text } = data
  const top = results[0]?.net ?? 0
  const winners = results.filter((r) => top > 0 && r.net === top)
  const player = (id: string) => players.find((p) => p.id === id)
  const face = (id: string, size: number, glow = false) => <Avatar initial={initial(player(id)?.name ?? '')} colorIndex={player(id)?.color_index ?? 0} size={size} glow={glow} />

  const gone = players.filter((p) => seats.find((x) => x.player_id === p.id)?.left_at)
  const transferRow = (t: Transfer, testId: string, key: string) => (
    <li key={key} className="card-row transfer" data-testid={testId}>
      <bdi className="strong ellipsis">{player(t.from)?.name}</bdi>
      {face(t.from, 34)}
      <span role="img" aria-label="תשלום אל"><Icon name="arrow-left" /></span>
      {face(t.to, 34)}
      <bdi className="strong ellipsis">{player(t.to)?.name}</bdi>
      <span className="amount"><Money agorot={t.amount} /></span>
    </li>
  )

  async function next() {
    setBusy(true)
    setFailed(null)
    try {
      nav(`/n/${await newTable(night!.group_id)}`)
    } catch {
      setFailed('אין חיבור. השולחן לא נפתח, נסו שוב')
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setFailed(null)
    try {
      await deleteNight(nightId)
      myTables.remove(nightId)
      nav(`/g/${night!.group_id}/leaderboard`, { replace: true, state: { from } })
    } catch (e) {
      setFailed(errorCode(e) === 'forbidden' ? 'אין לטלפון הזה הרשאה לפעולה' : 'אין חיבור. השולחן לא נמחק, נסו שוב')
      setDeleting(false)
      setBusy(false)
    }
  }

  const dock = (
    <>
      <LinkButton icon="whatsapp" href={whatsapp(text)}>שיתוף בוואטסאפ</LinkButton>
      {from
        ? <Button kind="ghost" className="side" onClick={() => nav(`/n/${from}`)}>חזרה לשולחן</Button>
        : <Button kind="ghost" className="side" loading={busy} onClick={next}>שולחן חדש</Button>}
    </>
  )
  const leaderboard = <Button kind="ghost" icon="crown" className="full" onClick={() => nav(`/g/${night.group_id}/leaderboard`, { state: { from } })}>טבלת הדירוג</Button>
  const toast = failed && <Toast kind="error">{failed}</Toast>
  const erase = adminToken.get() && <Button kind="danger" className="full" disabled={busy} onClick={() => setDeleting(true)}>מחיקת השולחן</Button>
  const sheet = deleting && <DeleteNightSheet night={night} busy={busy} offline={false} onConfirm={remove} onClose={() => setDeleting(false)} />

  // Even at the end, but an earlier payment can still have to go back.
  if (winners.length === 0 && paid.length === 0) {
    return (
      <main className="table-screen">
        <Scene seats={[]}>
          <img className="even-bank" src="/assets/table/bank.png" alt="" />
          {results.length === 0
            ? <FeltMessage low title="השולחן נסגר">אף אחד לא שיחק בו</FeltMessage>
            : <FeltMessage low title="ערב מאוזן">כולם סיימו עם מה שהביאו. אין מה להעביר</FeltMessage>}
        </Scene>
        <header className="table-head"><Scroller /></header>
        {toast}
        <div className="table-dock">{erase}{leaderboard}{dock}</div>
        {sheet}
      </main>
    )
  }

  return (
    <>
    <DimScreen dock={dock}>
      <Scroller inline />
      <section className="winner">
        {winners.length === 0 ? <h1>ערב מאוזן</h1> : <>
        <Icon name="crown" />
        <div className="winner-faces">{winners.map((w) => <span key={w.playerId}>{face(w.playerId, 76, true)}</span>)}</div>
        <h1>המקום הראשון: {winners.map((w, i) => <Fragment key={w.playerId}>{i > 0 && (i === winners.length - 1 ? ' ו' : ', ')}<bdi>{w.name}</bdi></Fragment>)}</h1>
        <div className="winner-amount win"><Money agorot={top} signed /></div>
        </>}
      </section>

      <section>
        <h2 className="section-title">מי משלם למי</h2>
        {transfers.length > 0 ? <ul className="stack-list">{transfers.map((t) => transferRow(t, 'transfer', `${t.from}-${t.to}`))}</ul>
          : <p className="sheet-text muted">הכול כבר הועבר</p>}
      </section>

      {paid.length > 0 && (
        <section>
          <h2 className="section-title">כבר הועבר בביט</h2>
          <ul className="stack-list">{paid.map((t, i) => transferRow(t, 'paid', String(i)))}</ul>
        </section>
      )}

      <section>
        <h2 className="section-title">איך כל אחד סיים</h2>
        <ul className="results">
          {results.map((r) => (
            <li key={r.playerId} className="card-row result" data-testid="result">
              {face(r.playerId, 34)}
              <bdi className="strong ellipsis grow">{r.name}</bdi>
              <span className={`amount ${r.net < 0 ? 'danger' : r.net > 0 ? 'win' : ''}`}><Money agorot={r.net} signed /></span>
            </li>
          ))}
        </ul>
        {gone.length > 0 && <p className="small muted">קמו לפני הסוף: {gone.map((p, i) => <Fragment key={p.id}>{i > 0 && ', '}<bdi>{p.name}</bdi></Fragment>)}</p>}
      </section>
      {leaderboard}
      {erase}
      {toast}
    </DimScreen>
    {sheet}
    </>
  )
}

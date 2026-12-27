import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  addBuyIn, cancelLeave, deleteNight, inviteUrl, leaveSelf, removePlayerFromNight, renameNight, renamePlayer, seatPlayer, seatSelf,
  selfBuyIn, setNightStatus, standUpPlayer, undoBuyIn, updateNightSettings, type BuyIn, type CashOut, type Payment, type Player,
} from '../data/api'
import { forgetActiveTables } from '../data/activeTables'
import { errorCode, type ErrorCode } from '../data/errors'
import { adminToken, recoveryCode } from '../data/hostToken'
import { participantSeat } from '../data/participantSeat'
import { myTables, newTable } from '../data/tables'
import { useNight, type LastBuyIn } from '../data/useNight'
import { formatChips } from '../domain/money'
import { countdownLabel } from '../domain/time'
import { peopleOf } from '../table/people'
import { FeltMessage, LoadingScene, NO_SEATS, Scene, type SeatView } from '../table/Scene'
import { Scroller } from '../table/Scroller'
import {
  AmountSheet, CancelLeaveSheet, CloseEmptySheet, ConfirmBuyInSheet, DeleteNightSheet, DetailsSheet, LeaveSheet, netOf, PlayerSheet,
  RemoveSheet, RenameSheet, Result, ReturnSheet, SeatSheet, SettingsSheet, type Settings,
} from '../table/sheets'
import { Button, IconButton, LinkButton } from '../ui/Button'
import { Money } from '../ui/Money'
import { Toast, type ToastKind } from '../ui/Toast'

const TOAST_MS = 4000

type OpenSheet =
  | { kind: 'seat'; seat: number; self: boolean }
  | { kind: 'player' | 'amount' | 'rename' | 'remove' | 'leave' | 'confirm'; playerId: string }
  | { kind: 'return'; seat: number }
  | { kind: 'unleave'; cashOutId: string }
  | { kind: 'settings' | 'details' | 'close' | 'delete' }

export function LiveTable() {
  const { nightId = '' } = useParams()
  return <Table key={nightId} nightId={nightId} />
}

function Table({ nightId }: { nightId: string }) {
  const nav = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const inviteParam = params.get('i')
  const { night, players, seats, buyIns, counts, cashOuts, isHost, bankAgorot, bankChips, lastBuyIn, loading, error, offline, reload } = useNight(nightId)

  const [mySeat, setMySeat] = useState(() => participantSeat.get(nightId))
  const [sheet, setSheet] = useState<OpenSheet | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ kind: ToastKind; text: ReactNode } | null>(null)
  const [fresh, setFresh] = useState<LastBuyIn | null>(null)
  const [share, setShare] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const celebrated = useRef<string | undefined>(undefined)
  const mine = useRef(false)
  const writing = useRef(false)

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000)
    return () => clearInterval(t)
  }, [])

  // Everyone follows the night to its count and settlement. One that ended empty has neither.
  const nobody = seats.length === 0
  useEffect(() => {
    if (night?.status === 'counting') nav(`/n/${nightId}/count`, { replace: true })
    if (night?.status === 'closed') nav(nobody ? '/' : `/n/${nightId}/settle`, { replace: true })
  }, [night?.status, nobody, nightId, nav])

  useEffect(() => {
    if (!night) return
    myTables.put(night, { openedAt: Date.now(), invite: inviteParam ?? undefined })
  }, [night, inviteParam])

  useEffect(() => {
    if (error?.message === 'not_found') myTables.remove(nightId)
  }, [error, nightId])

  // Arriving from another table's token opens this table's details.
  const loaded = !!night
  const wantsDetails = !!(location.state as { details?: boolean } | null)?.details
  useEffect(() => {
    if (!loaded || !wantsDetails) return
    setSheet({ kind: 'details' })
    nav({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [loaded, wantsDetails, nightId, nav, location.pathname, location.search])

  const open = night?.status === 'open'
  useEffect(() => {
    if (!isHost || !open || share || offline) return
    let alive = true
    inviteUrl(nightId).then((url) => { if (alive) setShare(url) }).catch(() => { /* retried after the next reconnect */ })
    return () => { alive = false }
  }, [isHost, open, share, offline, nightId])

  useEffect(() => {
    if (!lastBuyIn || celebrated.current === lastBuyIn.id) return
    const p = players.find((x) => x.id === lastBuyIn.playerId)
    if (!p) return // the name arrives with the next load
    celebrated.current = lastBuyIn.id
    const first = buyIns.filter((b) => b.player_id === p.id).length === 1
    setFresh(lastBuyIn)
    setToast({
      kind: 'chip',
      text: <><bdi>{p.name}</bdi>: {first ? 'כניסה של ' : 'עוד '}<Money agorot={lastBuyIn.agorot} />{mine.current && !first && '. טעות? המנהל יכול לבטל'}</>,
    })
    mine.current = false
  }, [lastBuyIn, players, buyIns])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => { setToast(null); setFresh(null) }, TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  if (loading) return <LoadingScene />

  if (error) {
    return (
      <main className="table-screen">
        <Scene seats={NO_SEATS}><FeltMessage title="השולחן לא נמצא">בקשו מהמנהל לשלוח את הקישור שוב</FeltMessage></Scene>
        {toast && <Toast kind={toast.kind}>{toast.text}</Toast>}
        <div className="table-dock">
          <Button onClick={() => nav('/', { replace: true })}>לשולחנות הפעילים</Button>
        </div>
      </main>
    )
  }

  if (!night) return <OfflineScene onRetry={reload} />
  if (!open) return <LoadingScene />

  const people = peopleOf({ players, seats, buyIns })
  const bySeat: SeatView[] = Array.from({ length: 9 }, (_, i) => {
    const p = people.find((x) => x.seat.seat_index === i)
    return p ? { player: p.player, buyIns: p.buyIns, chips: (p.agorot * night.ratio) / 100 } : null
  })
  const full = bySeat.every(Boolean)
  const invite = inviteParam ?? myTables.get(nightId)?.invite
  const mySelf = isHost ? undefined : people.find((p) => p.player.id === mySeat?.playerId)
  const me = mySelf?.seat.left_at ? undefined : mySelf
  /** This phone's player got up and can come back. */
  const away = mySelf?.seat.left_at ? mySelf : undefined
  const watching = !isHost && !mySelf && !invite
  const canSit = !isHost && !me && !!invite
  const sheetPerson = sheet && 'playerId' in sheet ? people.find((p) => p.player.id === sheet.playerId) : undefined
  const ends = night.ends_at ? countdownLabel(new Date(night.ends_at), now) : undefined
  const common = { busy: busy !== null, offline }

  /** Runs one write at a time. Codes in `on` are handled by the caller, the rest in one place. */
  async function run(name: string, write: () => Promise<void>, on: Partial<Record<ErrorCode, () => void>> = {}): Promise<void> {
    if (writing.current) return
    writing.current = true
    setBusy(name)
    try {
      await write()
    } catch (e) {
      const code = errorCode(e)
      if (on[code]) on[code]()
      else handle(code)
    } finally {
      writing.current = false
      setBusy(null)
    }
  }

  function handle(code: ErrorCode) {
    const text: Partial<Record<ErrorCode, string>> = {
      network: 'אין חיבור. הפעולה לא נשמרה',
      forbidden: 'אין לטלפון הזה הרשאה לפעולה',
      bad_name: 'השם צריך להיות באורך 1 עד 40 תווים',
      not_open: 'המשחק נעצר לספירה',
      closed: 'הערב כבר נסגר',
      not_seated: 'השחקן כבר קם מהשולחן',
      bad_chips: 'אין כל כך הרבה ז׳יטונים על השולחן. בדקו ונסו שוב',
      bad_payment: 'הסכומים השתנו בינתיים. בדקו ונסו שוב',
      chips_left: 'הז׳יטונים של הכניסה הזו כבר יצאו מהשולחן עם מי שקם',
      has_history: 'לשחקן יש קימה או העברה רשומה. קודם מבטלים אותה בפרטי השולחן',
      ratio_locked: 'אי אפשר לשנות את יחס הז׳יטונים אחרי שמישהו קם',
      table_full: 'אין כיסא פנוי. קודם מפנים כיסא',
    }
    setToast({ kind: code === 'network' ? 'offline' : 'error', text: text[code] ?? 'הפעולה לא נשמרה. נסו שוב' })
    void reload()
  }

  const close = () => { setSheet(null); setNameError(null) }
  const taken = (name: string) => () => setNameError(`כבר יש ${name} בשולחן. הוסיפו אות או כינוי`)

  function sit(seat: number, self: boolean, name: string) {
    void run('seat', async () => {
      if (self) {
        await seatSelf(nightId, invite!, seat, name)
        setMySeat(participantSeat.get(nightId))
        await reload()
      } else {
        await seatPlayer(nightId, seat, name)
        await reload()
      }
      close()
    }, {
      name_taken: taken(name),
      seat_taken: () => { close(); setToast({ kind: 'error', text: 'הכיסא נתפס, בחרו אחר' }); void reload() },
      ...(self && {
        forbidden: () => { close(); myTables.clearInvite(nightId); setToast({ kind: 'error', text: 'הקישור לא תקף. בקשו מהמנהל לשלוח אותו שוב' }) },
      }),
    })
  }

  function rebuy(playerId: string, agorot: number, then?: () => void) {
    void run('rebuy', async () => {
      await addBuyIn(nightId, playerId, agorot)
      await reload()
      then?.()
    })
  }

  function rebuySelf() {
    if (offline) return
    void run('self', async () => {
      mine.current = true
      await selfBuyIn(nightId)
      await reload()
      close()
    }, {
      forbidden: () => {
        mine.current = false
        close()
        participantSeat.clear(nightId)
        setMySeat(null)
        setToast({ kind: 'error', text: 'הכיסא שלך התפנה. אפשר לבחור כיסא מחדש' })
        void reload()
      },
    })
  }

  function undo(player: Player, b: BuyIn) {
    void run('undo', async () => {
      await undoBuyIn(nightId, b.id)
      await reload()
      setToast({ kind: 'chip', text: <><bdi>{player.name}</bdi>: כניסה של <Money agorot={b.agorot} /> בוטלה</> })
    }, { not_found: () => void reload() })
  }

  function remove(player: Player) {
    void run('remove', async () => {
      await removePlayerFromNight(nightId, player.id)
      await reload()
      close()
      setToast({ kind: 'chip', text: <>הכניסות של <bdi>{player.name}</bdi> נמחקו</> })
    }, { not_in_night: () => { close(); void reload() } })
  }

  function leave(player: Player, chips: number, payment: Payment | null, net: number) {
    void run('leave', async () => {
      if (isHost) await standUpPlayer(nightId, player.id, chips, payment)
      else await leaveSelf(nightId, chips, payment)
      await reload()
      close()
      setToast({ kind: 'chip', text: <>{isHost ? <><bdi>{player.name}</bdi>: קימה מהשולחן</> : 'קמת מהשולחן'}. <Result net={net} /></> })
    }, { not_seated: () => { close(); void reload() } })
  }

  function undoLeave(c: CashOut) {
    void run('unleave', async () => {
      await cancelLeave(nightId, c.id)
      await reload()
      setSheet({ kind: 'details' })
    }, { not_found: () => { close(); void reload() } })
  }

  function rename(playerId: string, name: string) {
    void run('rename', async () => {
      await renamePlayer(night!.group_id, playerId, name)
      await reload()
      close()
    }, { name_taken: taken(name) })
  }

  function saveSettings(s: Settings) {
    void run('settings', async () => {
      if (s.name !== night!.name) await renameNight(nightId, s.name)
      await updateNightSettings(nightId, s)
      await reload()
      close()
    })
  }

  function startCount() {
    void run('count', async () => {
      await setNightStatus(nightId, 'counting')
      nav(`/n/${nightId}/count`)
    })
  }

  function closeEmpty() {
    void run('close', async () => {
      await setNightStatus(nightId, 'closed')
      forgetActiveTables()
      nav('/', { replace: true })
    }, {
      // Someone sat down meanwhile: there is money to count after all.
      unbalanced: () => { close(); setToast({ kind: 'error', text: 'מישהו התיישב בינתיים, אז צריך לספור' }); void reload() },
    })
  }

  function deleteTable() {
    void run('delete', async () => {
      await deleteNight(nightId)
      forgetActiveTables()
      myTables.remove(nightId)
      nav('/', { replace: true })
    })
  }

  function openPlayer(p: Player) {
    if (isHost) setSheet({ kind: 'player', playerId: p.id })
    else if (p.id === me?.player.id) setSheet({ kind: 'confirm', playerId: p.id })
    else setSheet({ kind: 'details' })
  }

  const onEmpty = offline ? null
    : isHost ? (seat: number) => setSheet({ kind: 'seat', seat, self: false })
    : canSit && away ? (seat: number) => setSheet({ kind: 'return', seat })
    : canSit ? (seat: number) => setSheet({ kind: 'seat', seat, self: true })
    : null
  const buyinText = <Money agorot={night.default_buyin_agorot} />

  return (
    <main className="table-screen">
      <div inert={!!sheet}>
        <Scene seats={bySeat} onEmpty={onEmpty} emptyLabel={isHost ? 'להושבת שחקן' : 'להתיישבות'} onPlayer={openPlayer} meId={me?.player.id} fresh={fresh}>
          {people.length === 0 && isHost ? (
            <FeltMessage title="השולחן מוכן">הקישו + על כיסא כדי להושיב שחקן עם כניסה של {buyinText}</FeltMessage>
          ) : (
            <div className="bank">
              {bankAgorot > 0 && <img src="/assets/table/bank.png" alt="" />}
              <div className="bank-amount" data-testid="bank"><Money agorot={bankAgorot} /></div>
              <div className="bank-chips">{formatChips(bankChips)} ז׳יטונים על השולחן</div>
            </div>
          )}
        </Scene>

        <header className="table-head">
          <Scroller current={night} onCurrent={() => setSheet({ kind: 'details' })}
            onNew={watching ? () => void run('new', async () => { nav(`/n/${await newTable()}`) }) : undefined}
            leaderboard={watching ? undefined : { groupId: night.group_id, from: nightId }} />
          {watching && <IconButton icon="crown" label="טבלת הדירוג" onClick={() => nav(`/g/${night.group_id}/leaderboard`, { state: { from: nightId } })} />}
          {isHost && <IconButton icon="pencil-gold" label="הגדרות השולחן" disabled={offline} onClick={() => setSheet({ kind: 'settings' })} />}
          <div className="table-title">
            <h1><bdi>{night.name}</bdi></h1>
            <p>₪1 = {night.ratio} ז׳יטונים · כניסה {buyinText}</p>
            {ends !== undefined && <p className={ends === null ? 'danger' : undefined}>{ends === null ? 'הזמן נגמר' : <>עוד <bdi dir="ltr">{ends}</bdi> לסיום</>}</p>}
          </div>
        </header>

        <div className="table-dock">
          {offline ? (
            <>
              <Button onClick={() => void reload()}>ניסיון נוסף</Button>
              {isHost && <Button kind="ghost" icon="flag" className="side" disabled>סיום</Button>}
            </>
          ) : isHost ? (
            <>
              {share
                ? <LinkButton icon="whatsapp" href={whatsapp(`בואו לשולחן ״${night.name}״. בוחרים כיסא כאן: ${share}`)}>הזמנה בוואטסאפ</LinkButton>
                : <Button icon="whatsapp" disabled>הזמנה בוואטסאפ</Button>}
              <Button kind="ghost" icon="flag" className="side" disabled={busy === 'count'} onClick={people.length === 0 ? () => setSheet({ kind: 'close' }) : startCount}>סיום</Button>
            </>
          ) : me ? (
            <>
              <Button icon="plus" onClick={() => setSheet({ kind: 'confirm', playerId: me.player.id })}>עוד {buyinText} ל<bdi>{me.player.name}</bdi></Button>
              <Button kind="ghost" className="side" onClick={() => setSheet({ kind: 'leave', playerId: me.player.id })}>לקום</Button>
            </>
          ) : away ? (
            <Hint title={<>קמת מהשולחן. <Result net={netOf(away, cashOuts, night)} /></>}>{full ? 'השולחן מלא כרגע' : invite ? <>כדי לחזור עם כניסה חדשה, הקישו + על כיסא פנוי</> : 'כדי לחזור, בקשו מהמנהל'}</Hint>
          ) : full ? (
            <Hint title="השולחן מלא">אפשר לצפות. המנהל יכול לפנות כיסא</Hint>
          ) : canSit ? (
            <Hint title="בחרו כיסא פנוי">הקישו + ותתיישבו עם כניסה של {buyinText}</Hint>
          ) : (
            <Hint title="צפייה בשולחן">כדי להתיישב, בקשו מהמנהל קישור הזמנה</Hint>
          )}
        </div>
      </div>

      {offline ? <Toast kind="offline">אין חיבור. מה שמוצג עלול להיות ישן</Toast> : toast && <Toast kind={toast.kind}>{toast.text}</Toast>}

      {sheet?.kind === 'seat' && <SeatSheet {...common} night={night} self={sheet.self} error={nameError} onEdit={() => setNameError(null)} onSubmit={(name) => sit(sheet.seat, sheet.self, name)} onClose={close} />}
      {sheet?.kind === 'settings' && <SettingsSheet {...common} night={night} code={recoveryCode.get(night.group_id)} ratioLocked={cashOuts.length > 0} onSubmit={saveSettings} onClose={close}
        onDelete={adminToken.get() ? () => setSheet({ kind: 'delete' }) : undefined} />}
      {sheet?.kind === 'delete' && <DeleteNightSheet {...common} night={night} onConfirm={deleteTable} onClose={() => setSheet({ kind: 'settings' })} />}
      {sheet?.kind === 'close' && <CloseEmptySheet {...common} onConfirm={closeEmpty} onClose={close} />}
      {sheet?.kind === 'details' && <DetailsSheet data={{ night, players, seats, buyIns, counts, cashOuts }} onClose={close}
        onCancelLeave={isHost && !offline ? (c) => setSheet({ kind: 'unleave', cashOutId: c.id }) : undefined} />}
      {sheet?.kind === 'return' && away && <ReturnSheet {...common} night={night} onClose={close} onConfirm={() => sit(sheet.seat, true, away.player.name)} />}
      {sheet?.kind === 'unleave' && (() => {
        const c = cashOuts.find((x) => x.id === sheet.cashOutId)
        const p = c && people.find((x) => x.player.id === c.player_id)
        if (!c || !p) return null
        const back = !!p.seat.left_at && cashOuts.filter((x) => x.player_id === c.player_id).at(-1) === c
        return <CancelLeaveSheet {...common} player={p.player} cashOut={c} back={back} onConfirm={() => undoLeave(c)} onClose={() => setSheet({ kind: 'details' })} />
      })()}
      {sheet && sheetPerson && (() => {
        const back = () => { setNameError(null); setSheet({ kind: 'player', playerId: sheetPerson.player.id }) }
        const go = (kind: 'amount' | 'rename' | 'remove' | 'leave') => () => setSheet({ kind, playerId: sheetPerson.player.id })
        switch (sheet.kind) {
          case 'player': return (
            <PlayerSheet {...common} rebuying={busy === 'rebuy'} night={night} person={sheetPerson} onClose={close}
              onRebuy={() => rebuy(sheetPerson.player.id, night.default_buyin_agorot, close)} onUndo={(b) => undo(sheetPerson.player, b)}
              onOther={go('amount')} onRename={go('rename')} onStandUp={go('leave')}
              onRemove={cashOuts.some((c) => [c.player_id, c.pay_from, c.pay_to].includes(sheetPerson.player.id)) ? undefined : go('remove')} />
          )
          case 'amount': return <AmountSheet {...common} night={night} person={sheetPerson} onClose={back} onSubmit={(a) => rebuy(sheetPerson.player.id, a, close)} />
          case 'rename': return <RenameSheet {...common} person={sheetPerson} error={nameError} onEdit={() => setNameError(null)} onClose={back} onSubmit={(name) => rename(sheetPerson.player.id, name)} />
          case 'confirm': return <ConfirmBuyInSheet {...common} night={night} person={sheetPerson} onClose={close} onConfirm={rebuySelf} />
          case 'leave': return (
            <LeaveSheet {...common} night={night} person={sheetPerson} cashOuts={cashOuts} onTable={bankChips} self={!isHost} onClose={isHost ? back : close}
              others={people.filter((p) => p !== sheetPerson && p.buyIns.length > 0).map((p) => p.player)}
              onSubmit={(chips, payment, net) => leave(sheetPerson.player, chips, payment, net)} />
          )
          case 'remove': return <RemoveSheet {...common} person={sheetPerson} onClose={back} onConfirm={() => remove(sheetPerson.player)} />
        }
      })()}
    </main>
  )
}

export const whatsapp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

function Hint({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <div className="hint"><strong>{title}</strong><span>{children}</span></div>
}

/** Nothing could be read yet, so there is no table to show behind the message. */
export function OfflineScene({ error, onRetry }: { error?: Error; onRetry: () => void }) {
  const code = error ? errorCode(error) : 'network'
  return (
    <main className="table-screen">
      <Scene seats={NO_SEATS}>
        {code === 'config' && <FeltMessage title="האתר לא מוגדר">הגרסה הזו נבנתה בלי הכתובת והמפתח של Supabase</FeltMessage>}
        {code !== 'config' && code !== 'network' && <FeltMessage title="משהו השתבש"><bdi dir="ltr">{error?.message}</bdi></FeltMessage>}
      </Scene>
      {code === 'network'
        ? <Toast kind="offline">אין חיבור. לא הצלחנו לפתוח את השולחן</Toast>
        : <Toast kind="error">לא הצלחנו לפתוח את השולחן</Toast>}
      <div className="table-dock"><Button onClick={onRetry}>ניסיון נוסף</Button></div>
    </main>
  )
}

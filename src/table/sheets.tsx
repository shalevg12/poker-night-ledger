import { useState } from 'react'
import type { BuyIn, CashOut, Night, NightData, Payment, Player } from '../data/api'
import { chipsToAgorot, formatChips, formatShekels, parseShekels, shekelsToChips } from '../domain/money'
import { outstanding, paymentsOf } from '../domain/settlement'
import { clock, dayLabel, nextOccurrence } from '../domain/time'
import { Avatar } from '../ui/Avatar'
import { Button, IconButton } from '../ui/Button'
import { Field, Option, Options } from '../ui/Field'
import { Money } from '../ui/Money'
import { Sheet } from '../ui/Sheet'
import { peopleOf, type Person } from './people'
import { initial } from './Scene'

const MAX_NAME = 40
/** Six digits is far beyond any home game and still fits the database. */
const digits = (s: string) => s.replace(/\D/g, '').slice(0, 6)
const validName = (s: string) => s.trim().length > 0 && s.trim().length <= MAX_NAME
const chipsOf = (agorot: number, night: Night) => formatChips(shekelsToChips(agorot / 100, night.ratio))

type Common = { onClose: () => void; busy: boolean; offline: boolean }

const PersonAvatar = ({ person }: { person: Person }) => (
  <Avatar initial={initial(person.player.name)} colorIndex={person.player.color_index} size={56} />
)

/** 09/10/11: a name for an empty seat. */
export function SeatSheet({ night, self, error, onEdit, onSubmit, onClose, busy, offline }: Common & {
  night: Night
  self: boolean
  error: string | null
  onEdit: () => void
  onSubmit: (name: string) => void
}) {
  const [name, setName] = useState('')
  const amount = <Money agorot={night.default_buyin_agorot} />
  const blocked = busy || offline || !!error || !validName(name)
  return (
    <Sheet
      title={self ? 'איך קוראים לך?' : 'מי יושב כאן?'}
      sub={<>{self ? 'הכניסה הראשונה שלך: ' : 'כניסה ראשונה '}{amount}, שהם {chipsOf(night.default_buyin_agorot, night)} ז׳יטונים</>}
      onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(name.trim()) }}
    >
      <Field label={self ? 'השם שלך' : 'שם השחקן'} value={name} maxLength={MAX_NAME} autoFocus enterKeyHint="go" error={error} onChange={(e) => { setName(e.target.value); onEdit() }} />
      <Button type="submit" disabled={blocked} loading={busy}>{self ? 'להתיישב עם ' : 'להושיב עם '}{amount}</Button>
    </Sheet>
  )
}

const ORDINALS = ['ראשונה', 'שנייה', 'שלישית', 'רביעית', 'חמישית', 'שישית', 'שביעית', 'שמינית', 'תשיעית', 'עשירית']

/** 12: one player, for the admin. */
export function PlayerSheet({ night, person, onRebuy, onUndo, onOther, onRename, onRemove, onStandUp, onClose, busy, rebuying, offline }: Common & {
  night: Night
  person: Person
  rebuying: boolean
  onRebuy: () => void
  onUndo: (b: BuyIn) => void
  onOther: () => void
  onRename: () => void
  onStandUp: () => void
  /** Missing for someone with a recorded leave or payment. */
  onRemove?: () => void
}) {
  const off = busy || offline
  return (
    <Sheet
      avatar={<PersonAvatar person={person} />} title={<bdi>{person.player.name}</bdi>} onClose={onClose}
      sub={<>מ־{clock(person.seat.joined_at)} · <Money agorot={person.agorot} /> · {chipsOf(person.agorot, night)} ז׳יטונים</>}
    >
      <div className="row rebuy-row">
        <Button icon="plus" disabled={off} loading={rebuying} onClick={onRebuy}>עוד <Money agorot={night.default_buyin_agorot} /></Button>
        <Button kind="ghost" disabled={off} onClick={onOther}>סכום אחר</Button>
      </div>
      <ul className="sheet-list buy-ins" aria-label="כניסות">
        {person.buyIns.map((b, i) => (
          <li key={b.id} className="buy-in">
            <img src="/assets/table/chip.png" alt="" width={34} height={28} />
            <div className="grow">
              <div className="strong">כניסה {ORDINALS[i] ?? i + 1}</div>
              <div className="small muted">{clock(b.created_at)}</div>
            </div>
            <span className="amount"><Money agorot={b.agorot} /></span>
            <IconButton icon="undo" className="undo" label={`ביטול כניסה ${ORDINALS[i] ?? i + 1}, ${formatShekels(b.agorot)}`} disabled={off} onClick={() => onUndo(b)} />
          </li>
        )).reverse()}
      </ul>
      <Button kind="ghost" disabled={off} onClick={onStandUp}>להקים מהשולחן</Button>
      <div className="row even">
        <Button kind="ghost" icon="pencil" disabled={off} onClick={onRename}>שינוי שם</Button>
        {onRemove && <Button kind="danger" disabled={off} onClick={onRemove}>הסרה (טעות)</Button>}
      </div>
    </Sheet>
  )
}

/** 13: a re-buy of any whole amount. */
export function AmountSheet({ night, person, onSubmit, onClose, busy, offline }: Common & { night: Night; person: Person; onSubmit: (agorot: number) => void }) {
  const [value, setValue] = useState('')
  const agorot = Number(value) * 100
  const blocked = busy || offline || agorot <= 0
  return (
    <Sheet avatar={<PersonAvatar person={person} />} title={<bdi>{person.player.name}</bdi>} sub="בכמה נכנסים?" onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(agorot) }}>
      <div className="options" role="group" aria-label="סכומים מוכנים">
        {[50, 100, 150, 200].map((n) => <Option key={n} selected={value === String(n)} onClick={() => setValue(String(n))}><Money agorot={n * 100} /></Option>)}
      </div>
      <Field label="סכום אחר בשקלים" inputMode="numeric" enterKeyHint="go" autoFocus value={value} onChange={(e) => setValue(digits(e.target.value))}
        help={agorot > 0 ? `שווה ${chipsOf(agorot, night)} ז׳יטונים` : 'שקלים שלמים בלבד'} />
      <Button type="submit" disabled={blocked} loading={busy}>{agorot > 0 ? <>כניסה של <Money agorot={agorot} /></> : 'כניסה'}</Button>
    </Sheet>
  )
}

/** 14 */
export function RenameSheet({ person, error, onEdit, onSubmit, onClose, busy, offline }: Common & { person: Person; error: string | null; onEdit: () => void; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(person.player.name)
  const blocked = busy || offline || !!error || !validName(name) || name.trim() === person.player.name
  return (
    <Sheet avatar={<PersonAvatar person={person} />} title={<bdi>{person.player.name}</bdi>} sub="השם ישתנה גם בערבים קודמים" onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(name.trim()) }}>
      <Field label="שם השחקן" value={name} maxLength={MAX_NAME} autoFocus enterKeyHint="done" error={error} onChange={(e) => { setName(e.target.value); onEdit() }} />
      <Button type="submit" disabled={blocked} loading={busy}>שמירה</Button>
    </Sheet>
  )
}

/** 15 */
export function RemoveSheet({ person, onConfirm, onClose, busy, offline }: Common & { person: Person; onConfirm: () => void }) {
  const n = person.buyIns.length
  const total = <>(<Money agorot={person.agorot} />)</>
  return (
    <Sheet
      avatar={<PersonAvatar person={person} />} title={<>להסיר את <bdi>{person.player.name}</bdi>?</>} onClose={onClose}
      sub={n === 0 ? 'אין כניסות למחוק' : n === 1 ? <>כניסה אחת {total} תימחק, כאילו לא ישב בשולחן</> : <>{n} כניסות {total} יימחקו, כאילו לא ישב בשולחן</>}
    >
      <p className="sheet-text">זה מיועד לתיקון טעות בלבד. מי ששיחק וסיים: להשתמש ב״להקים מהשולחן״.</p>
      <div className="row even">
        <Button kind="danger" icon="user-minus" disabled={busy || offline} loading={busy} onClick={onConfirm}>הסרה ומחיקה</Button>
        <Button kind="ghost" onClick={onClose}>ביטול</Button>
      </div>
    </Sheet>
  )
}

/** Ending a table nobody sat at: there is nothing to count. */
export function CloseEmptySheet({ onConfirm, onClose, busy, offline }: Common & { onConfirm: () => void }) {
  return (
    <Sheet title="לסגור את השולחן?" sub="אין בו שחקנים, אז אין מה לספור" onClose={onClose}>
      <p className="sheet-text">אי אפשר לפתוח אותו שוב אחרי הסגירה.</p>
      <div className="row even">
        <Button disabled={busy || offline} loading={busy} onClick={onConfirm}>סגירת השולחן</Button>
        <Button kind="ghost" onClick={onClose}>ביטול</Button>
      </div>
    </Sheet>
  )
}

export type Settings = { name: string; ratio: number; defaultBuyinAgorot: number; endsAt: Date | null }

/** 16 */
export function SettingsSheet({ night, code, ratioLocked, onSubmit, onDelete, onClose, busy, offline }: Common & {
  night: Night
  /** null when the group was opened before this phone started keeping the code. */
  code: string | null
  /** Someone left already, and another ratio would change their result. */
  ratioLocked: boolean
  onSubmit: (s: Settings) => void
  /** System admin only. */
  onDelete?: () => void
}) {
  const before = night.default_buyin_agorot / 100
  const [name, setName] = useState(night.name)
  const [ratio, setRatio] = useState(night.ratio)
  const [buyin, setBuyin] = useState(String(before))
  const [other, setOther] = useState(![20, 50, 100].includes(before))
  const [time, setTime] = useState(night.ends_at ? clock(night.ends_at) : '')
  const agorot = Number(buyin) * 100
  const blocked = busy || offline || !validName(name) || agorot <= 0

  function submit() {
    if (blocked) return
    const kept = night.ends_at && clock(night.ends_at) === time
    onSubmit({ name: name.trim(), ratio, defaultBuyinAgorot: agorot, endsAt: !time ? null : kept ? new Date(night.ends_at!) : nextOccurrence(time) })
  }

  return (
    <Sheet title="הגדרות השולחן" sub="הכניסות שכבר נרשמו לא ישתנו" onClose={onClose} onSubmit={submit}>
      <div className="sheet-list settings">
        <Field label="שם השולחן" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
        {ratioLocked ? (
          <div className="field">
            <div className="field-label">₪1 = {ratio} ז׳יטונים</div>
            <div className="field-note">אי אפשר לשנות אחרי שמישהו קם מהשולחן</div>
          </div>
        ) : (
          <Options label="כמה ז׳יטונים שווה ₪1">
            {[5, 10, 20, 100].map((r) => <Option key={r} selected={ratio === r} onClick={() => setRatio(r)}>{r}</Option>)}
          </Options>
        )}
        {other ? (
          <Field label="סכום כניסה רגיל בשקלים" inputMode="numeric" value={buyin} onChange={(e) => setBuyin(digits(e.target.value))} />
        ) : (
          <Options label="סכום כניסה רגיל">
            {[20, 50, 100].map((n) => <Option key={n} selected={buyin === String(n)} onClick={() => setBuyin(String(n))}><Money agorot={n * 100} /></Option>)}
            <Option onClick={() => { setOther(true); setBuyin('') }}>אחר</Option>
          </Options>
        )}
        <Options label="שעת סיום">
          <Option selected={!time} onClick={() => setTime('')}>בלי שעת סיום</Option>
          {/* The system picker opens from a real time input laid over the option. */}
          <span className={time ? 'option time on' : 'option time'}>
            <span aria-hidden="true">{time ? <bdi dir="ltr">{time}</bdi> : 'בחירת שעה'}</span>
            <input type="time" aria-label="בחירת שעה" value={time} onChange={(e) => setTime(e.target.value)}
              onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* opens by itself */ } }} />
          </span>
        </Options>
        <div className="field">
          <div className="field-label">קוד שחזור למנהל</div>
          {code && <bdi dir="ltr" className="recovery-code">{code}</bdi>}
          <div className="field-note">{code
            ? 'מעביר את הניהול לטלפון אחר, למשל אם הטלפון הזה אבד. כדאי לשמור במקום בטוח ולא לשתף'
            : 'הקוד הוצג פעם אחת כשנפתחה החבורה, ולא נשמר בטלפון הזה'}</div>
        </div>
        {onDelete && <Button kind="danger" disabled={busy || offline} onClick={onDelete}>מחיקת השולחן</Button>}
      </div>
      <Button type="submit" disabled={blocked} loading={busy}>שמירה</Button>
    </Sheet>
  )
}

export function PeopleList({ night, people }: { night: Night; people: Person[] }) {
  return (
    <ul className="sheet-list people" tabIndex={0} aria-label="משתתפים">
      {people.map((p) => (
        <li key={p.player.id} className="card-row">
          <Avatar initial={initial(p.player.name)} colorIndex={p.player.color_index} size={40} />
          <div className="grow">
            <bdi className="strong wrap">{p.player.name}</bdi>
            <div className="small muted">
              מ־{clock(p.seat.joined_at)}{p.buyIns.length > 0 && ' · '}
              {p.buyIns.map((b, i) => <span key={b.id}>{i > 0 && ' + '}<Money agorot={b.agorot} /></span>)}
            </div>
          </div>
          <div className="row-total">
            <span className="amount"><Money agorot={p.agorot} /></span>
            <span className="caption muted">{chipsOf(p.agorot, night)} ז׳יטונים</span>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** 17: who takes part in the table on screen. */
export function DetailsSheet({ data, onCancelLeave, onClose }: { data: NightData; onCancelLeave?: (c: CashOut) => void; onClose: () => void }) {
  const { night } = data
  const everyone = peopleOf(data)
  const people = everyone.filter((p) => !p.seat.left_at)
  const total = everyone.reduce((t, p) => t + p.agorot, 0) - data.cashOuts.reduce((t, c) => t + chipsToAgorot(c.chips, night.ratio), 0)
  return (
    <Sheet title={<bdi>{night.name}</bdi>} onClose={onClose}
      sub={<>{dayLabel(night.created_at)} · {people.length === 1 ? 'שחקן אחד' : `${people.length} שחקנים`} · <Money agorot={total} /> על השולחן</>}>
      <div className="sheet-list details">
        {people.length > 0 ? <PeopleList night={night} people={people} /> : <p className="sheet-text muted">אין כרגע שחקנים בשולחן</p>}
        {data.cashOuts.length > 0 && <LeftList data={data} everyone={everyone} onCancel={onCancelLeave} />}
      </div>
    </Sheet>
  )
}

function LeftList({ data, everyone, onCancel }: { data: NightData; everyone: Person[]; onCancel?: (c: CashOut) => void }) {
  const { night, cashOuts, players } = data
  return (
    <section>
      <h3 className="section-title">קמו מהשולחן</h3>
      <ul className="stack-list" aria-label="קמו מהשולחן">
        {cashOuts.map((c) => {
          const p = everyone.find((x) => x.player.id === c.player_id)
          if (!p) return null
          const other = players.find((x) => x.id === (c.pay_from === c.player_id ? c.pay_to : c.pay_from))
          return (
            <li key={c.id} className="card-row left-row">
              <Avatar initial={initial(p.player.name)} colorIndex={p.player.color_index} size={40} />
              <div className="grow">
                <bdi className="strong wrap">{p.player.name}</bdi>
                <div className="small muted">ב־{clock(c.created_at)}{p.seat.left_at ? <> · <Result net={netOf(p, cashOuts, night)} /></> : ' · חזר לשחק'}</div>
                {other && c.pay_agorot && <div className="small muted">{c.pay_from === c.player_id ? 'שולם בביט ל' : 'התקבל בביט מ'}<bdi>{other.name}</bdi>: <Money agorot={c.pay_agorot} /></div>}
              </div>
              <div className="row-total">
                <span className="amount"><Money agorot={chipsToAgorot(c.chips, night.ratio)} /></span>
                <span className="caption muted">{formatChips(c.chips)} ז׳יטונים</span>
              </div>
              {onCancel && <IconButton icon="undo" className="undo" label={`ביטול הקימה של ${p.player.name}`} onClick={() => onCancel(c)} />}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Result so far of someone away from the table: chips they left with, less all of their buy-ins. */
export const netOf = (p: Person, cashOuts: CashOut[], night: Night, chips = 0) =>
  chipsToAgorot(cashOuts.reduce((t, c) => t + (c.player_id === p.player.id ? c.chips : 0), chips), night.ratio) - p.agorot

export const Result = ({ net }: { net: number }) => (net === 0 ? <>יצא מאוזן</> : <>{net < 0 ? 'הפסד' : 'רווח'} <Money agorot={Math.abs(net)} /></>)

/** A player's own re-buy asks first. */
export function ConfirmBuyInSheet({ night, person, onConfirm, onClose, busy, offline }: Common & { night: Night; person: Person; onConfirm: () => void }) {
  const amount = <Money agorot={night.default_buyin_agorot} />
  return (
    <Sheet title={<>להוסיף כניסה של {amount}?</>} sub={<>סך הכול הכניסות שלך יהיו <Money agorot={person.agorot + night.default_buyin_agorot} /></>} onClose={onClose}>
      <div className="row even">
        <Button disabled={busy || offline} loading={busy} onClick={onConfirm}>כן, להוסיף</Button>
        <Button kind="ghost" onClick={onClose}>ביטול</Button>
      </div>
    </Sheet>
  )
}

/** Someone who left sits down again. */
export function ReturnSheet({ night, onConfirm, onClose, busy, offline }: Common & { night: Night; onConfirm: () => void }) {
  return (
    <Sheet title="לחזור לשולחן?" sub="התוצאה עד עכשיו נשמרת" onClose={onClose}>
      <div className="row even">
        <Button disabled={busy || offline} loading={busy} onClick={onConfirm}>כניסה חדשה של <Money agorot={night.default_buyin_agorot} /></Button>
        <Button kind="ghost" onClick={onClose}>ביטול</Button>
      </div>
    </Sheet>
  )
}

/** Admin: a leave recorded by mistake. */
export function CancelLeaveSheet({ player, cashOut, back, onConfirm, onClose, busy, offline }: Common & { player: Player; cashOut: CashOut; back: boolean; onConfirm: () => void }) {
  return (
    <Sheet title={<>לבטל את הקימה של <bdi>{player.name}</bdi>?</>} sub={back ? 'השחקן יחזור לשבת, בלי כניסה חדשה' : 'רק הקימה הזו תימחק'} onClose={onClose}>
      <p className="sheet-text">{formatChips(cashOut.chips)} ז׳יטונים יחזרו לשולחן{cashOut.pay_agorot ? ', וההעברה בביט שנרשמה איתה תימחק' : ''}.</p>
      <div className="row even">
        <Button disabled={busy || offline} loading={busy} onClick={onConfirm}>ביטול הקימה</Button>
        <Button kind="ghost" onClick={onClose}>חזרה</Button>
      </div>
    </Sheet>
  )
}

/** Leaving the table: chips, then what was already paid. The second step is skipped when nothing is owed. */
export function LeaveSheet({ night, person, others, cashOuts, onTable, self, onSubmit, onClose, busy, offline }: Common & {
  night: Night
  person: Person
  /** Whoever can be on the other side of a payment. */
  others: Player[]
  cashOuts: CashOut[]
  /** Chips on the table, the most anyone can leave with. */
  onTable: number
  self: boolean
  onSubmit: (chips: number, payment: Payment | null, net: number) => void
}) {
  const [step, setStep] = useState<'chips' | 'pay'>('chips')
  const [value, setValue] = useState('')
  const [paid, setPaid] = useState(false)
  const [other, setOther] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const id = person.player.id
  const chips = Number(value)
  const tooMany = chips > onTable
  const net = netOf(person, cashOuts, night, chips)
  const owed = outstanding(id, net, paymentsOf(cashOuts))
  const max = Math.abs(owed)
  const off = busy || offline
  const chipsBlocked = off || value === '' || tooMany
  const agorot = parseShekels(amount)
  const badAmount = amount !== '' && (agorot === null || agorot <= 0 || agorot > max)
  const payBlocked = off || (paid && (!other || !agorot || badAmount))
  const last = self ? 'לקום מהשולחן' : 'להקים מהשולחן'

  function next() {
    if (chipsBlocked) return
    if (owed === 0) return onSubmit(chips, null, net)
    setPaid(false)
    setOther(null)
    setAmount(String(max / 100))
    setStep('pay')
  }
  function finish() {
    if (payBlocked) return
    onSubmit(chips, paid ? { from: owed < 0 ? id : other!, to: owed < 0 ? other! : id, amount: agorot! } : null, net)
  }

  if (step === 'chips') {
    return (
      <Sheet key="chips" title={self ? 'לקום מהשולחן' : <>להקים את <bdi>{person.player.name}</bdi></>} sub="הכיסא יתפנה, והכניסות יישמרו" onClose={onClose} onSubmit={next}>
        <Field label={self ? 'כמה ז׳יטונים יש לך?' : 'כמה ז׳יטונים יש לשחקן?'} inputMode="numeric" enterKeyHint="next" autoFocus value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 9))}
          error={tooMany ? `יש על השולחן רק ${formatChips(onTable)} ז׳יטונים` : undefined} help="אם לא נשאר כלום, להקליד 0" />
        {value !== '' && !tooMany && (
          <div className="leave-result" role="status">
            <div className="small muted">כניסות <Money agorot={person.agorot} /> · הז׳יטונים שווים <Money agorot={net + person.agorot} /></div>
            <div className={`leave-net ${net < 0 ? 'danger' : net > 0 ? 'win' : ''}`}><Result net={net} /></div>
            {owed !== net && <div className="small muted">{owed === 0 ? 'הכול כבר הועבר' : <>אחרי מה שכבר הועבר נשאר {owed < 0 ? 'לשלם' : 'לקבל'} <Money agorot={max} /></>}</div>}
          </div>
        )}
        <Button type="submit" disabled={chipsBlocked} loading={busy}>{value !== '' && !tooMany && owed === 0 ? last : 'המשך'}</Button>
      </Sheet>
    )
  }
  return (
    <Sheet key="pay" title="כבר העברתם כסף?" sub={owed === net ? <Result net={net} /> : <>נשאר {owed < 0 ? 'לשלם' : 'לקבל'} <Money agorot={max} /></>} onClose={() => setStep('chips')} onSubmit={finish}>
      <div className="sheet-list settings">
      <div className="pay-choice" role="group" aria-label="כבר העברתם כסף?">
        <Option selected={!paid} onClick={() => setPaid(false)}>לא, נתחשבן בסוף הערב</Option>
        <Option selected={paid} onClick={() => setPaid(true)}>{self ? (owed < 0 ? 'העברתי בביט ל...' : 'קיבלתי בביט מ...') : owed < 0 ? 'השחקן העביר בביט ל...' : 'השחקן קיבל בביט מ...'}</Option>
      </div>
      {paid && (
        <>
          <Options label={owed < 0 ? 'למי?' : 'ממי?'} wrap>
            {others.map((p) => <Option key={p.id} selected={other === p.id} onClick={() => setOther(p.id)}><bdi className="ellipsis">{p.name}</bdi></Option>)}
          </Options>
          <Field label="כמה? (₪)" inputMode="decimal" enterKeyHint="done" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
            error={badAmount ? `סכום עד ${formatShekels(max)}` : undefined} help={`אפשר גם חלק מהסכום, עד ${formatShekels(max)}`} />
        </>
      )}
      </div>
      <Button type="submit" disabled={payBlocked} loading={busy}>{last}</Button>
    </Sheet>
  )
}

/** System admin only. */
export function DeleteNightSheet({ night, onConfirm, onClose, busy, offline }: Common & { night: Night; onConfirm: () => void }) {
  return (
    <Sheet title="למחוק את השולחן?" sub={<bdi>{night.name}</bdi>} onClose={onClose}>
      <p className="sheet-text">כל הכניסות והספירות שלו יימחקו, וגם טבלת הדירוג תשתנה. אי אפשר לבטל את המחיקה.</p>
      <div className="row even">
        <Button kind="danger" disabled={busy || offline} loading={busy} onClick={onConfirm}>מחיקה</Button>
        <Button kind="ghost" onClick={onClose}>ביטול</Button>
      </div>
    </Sheet>
  )
}

export function AdminSheet({ error, onEdit, onSubmit, onClose, busy }: Omit<Common, 'offline'> & { error: string | null; onEdit: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('')
  const blocked = busy || code.length !== 6
  return (
    <Sheet title="כניסת אדמין" sub="עריכה, סגירה ומחיקה של כל השולחנות" onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(code) }}>
      <Field label="קוד אדמין" inputMode="numeric" autoComplete="off" enterKeyHint="go" autoFocus value={code} error={error} help="6 ספרות"
        onChange={(e) => { setCode(digits(e.target.value)); onEdit() }} />
      <Button type="submit" disabled={blocked} loading={busy}>כניסה</Button>
    </Sheet>
  )
}

/** Moves a group's management to this phone, from the leaderboard. */
export function RecoverySheet({ error, onEdit, onSubmit, onClose, busy }: Omit<Common, 'offline'> & { error: string | null; onEdit: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('')
  const blocked = busy || code.length !== 6
  return (
    <Sheet title="שחזור הניהול" sub="הניהול יעבור לטלפון הזה, והטלפון הקודם יאבד אותו" onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(code) }}>
      <Field label="קוד שחזור" inputMode="numeric" enterKeyHint="go" autoFocus value={code} error={error} help="6 ספרות, מתוך הגדרות השולחן בטלפון של המנהל"
        onChange={(e) => { setCode(digits(e.target.value)); onEdit() }} />
      <Button type="submit" disabled={blocked} loading={busy}>שחזור הניהול</Button>
    </Sheet>
  )
}

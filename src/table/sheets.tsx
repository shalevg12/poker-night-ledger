import { useState } from 'react'
import type { BuyIn, Night, NightData } from '../data/api'
import { formatChips, formatShekels, shekelsToChips } from '../domain/money'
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
export function PlayerSheet({ night, person, onRebuy, onUndo, onOther, onRename, onRemove, onClose, busy, rebuying, offline }: Common & {
  night: Night
  person: Person
  rebuying: boolean
  onRebuy: () => void
  onUndo: (b: BuyIn) => void
  onOther: () => void
  onRename: () => void
  onRemove: () => void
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
      <div className="row even">
        <Button kind="ghost" icon="pencil" disabled={off} onClick={onRename}>שינוי שם</Button>
        <Button kind="danger" icon="user-minus" disabled={off} onClick={onRemove}>הסרה</Button>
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
    <Sheet avatar={<PersonAvatar person={person} />} title={<bdi>{person.player.name}</bdi>} sub="כמה נכנס לקופה?" onClose={onClose} onSubmit={() => { if (!blocked) onSubmit(agorot) }}>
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
      sub={n === 0 ? 'אין כניסות למחוק' : n === 1 ? <>כניסה אחת {total} תימחק מהקופה</> : <>{n} כניסות {total} יימחקו מהקופה</>}
    >
      <p className="sheet-text">זה מיועד לתיקון טעות. מי ששיחק ופרש נשאר בשולחן עד הספירה.</p>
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
export function SettingsSheet({ night, code, onSubmit, onDelete, onClose, busy, offline }: Common & {
  night: Night
  /** null when the group was opened before this phone started keeping the code. */
  code: string | null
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
        <Options label="כמה ז׳יטונים שווה ₪1">
          {[5, 10, 20, 100].map((r) => <Option key={r} selected={ratio === r} onClick={() => setRatio(r)}>{r}</Option>)}
        </Options>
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
export function DetailsSheet({ data, onClose }: { data: NightData; onClose: () => void }) {
  const { night } = data
  const people = peopleOf(data)
  const total = people.reduce((t, p) => t + p.agorot, 0)
  return (
    <Sheet title={<bdi>{night.name}</bdi>} onClose={onClose}
      sub={<>{dayLabel(night.created_at)} · {people.length === 1 ? 'שחקן אחד' : `${people.length} שחקנים`} · <Money agorot={total} /> בקופה</>}>
      {people.length > 0 ? <PeopleList night={night} people={people} /> : <p className="sheet-text muted">עוד אין שחקנים בשולחן</p>}
    </Sheet>
  )
}

/** Moves a group's management to this phone, from the leaderboard. */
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

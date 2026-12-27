import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useActiveTables } from '../data/activeTables'
import { errorCode } from '../data/errors'
import { hostToken } from '../data/hostToken'
import { lastGroup, newTable } from '../data/tables'
import { clock } from '../domain/time'
import { FeltMessage, LoadingScene, Scene } from '../table/Scene'
import { IconButton } from '../ui/Button'
import { DimScreen } from '../ui/DimScreen'
import { Icon } from '../ui/Icon'
import { Toast } from '../ui/Toast'
import { OfflineScene } from './LiveTable'

/** Everyone's active tables. Only when there are none: a big +, the one thing here that opens a table. */
export function Home() {
  const nav = useNavigate()
  const { nights, error, reload } = useActiveTables()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const group = lastGroup()

  async function open() {
    setBusy(true)
    setFailure(null)
    try {
      nav(`/n/${await newTable()}`)
    } catch (e) {
      setFailure(errorCode(e) === 'forbidden' ? 'אין לטלפון הזה הרשאה לפעולה' : 'אין חיבור. השולחן לא נפתח, נסו שוב')
      setBusy(false)
    }
  }

  if (!nights) return error ? <OfflineScene error={error} onRetry={reload} /> : <LoadingScene label="טוענים שולחנות…" />

  const crown = group && <IconButton icon="crown" label="טבלת הדירוג" onClick={() => nav(`/g/${group}/leaderboard`)} />

  if (nights.length === 0) {
    return (
      <main className="table-screen">
        <Scene seats={[]}>
          <button type="button" className="big-plus" aria-label="פתיחת שולחן" aria-busy={busy || undefined} disabled={busy} onClick={open}><Icon name="plus" /></button>
          <FeltMessage low title="אין שולחן פעיל">{busy ? 'פותחים שולחן…' : 'הקישו + כדי לפתוח שולחן'}</FeltMessage>
        </Scene>
        {crown && <div className="home-crown">{crown}</div>}
        {failure && <Toast kind="error">{failure}</Toast>}
      </main>
    )
  }

  return (
    <DimScreen>
      <header className="dim-head">
        <div className="grow">
          <h1>שולחנות פעילים</h1>
          <p>בחרו שולחן כדי להיכנס</p>
        </div>
        {crown}
      </header>
      <ul className="stack-list">
        {nights.map((n) => (
          <li key={n.id}>
            <Link to={`/n/${n.id}`} className="card-row table-link">
              <div className="grow">
                <bdi className="strong ellipsis">{n.name}</bdi>
                <div className="small muted">נפתח ב־{clock(n.created_at)} · {n.status === 'counting' ? 'בספירה' : 'פתוח'}{hostToken.get(n.group_id) && ' · בניהול שלך'}</div>
              </div>
              <Icon name="arrow-left" />
            </Link>
          </li>
        ))}
      </ul>
      {error && <Toast kind="offline">אין חיבור. מה שמוצג עלול להיות ישן</Toast>}
    </DimScreen>
  )
}

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useActiveTables } from '../data/activeTables'
import { errorCode } from '../data/errors'
import { lastGroup, newTable } from '../data/tables'
import { FeltMessage, LoadingScene, Scene } from '../table/Scene'
import { Scroller } from '../table/Scroller'
import { Icon } from '../ui/Icon'
import { Toast } from '../ui/Toast'
import { OfflineScene } from './LiveTable'

/** An empty table with a big +, the one thing here that opens a table. Everyone's active tables are in the scroller above it. */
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

  return (
    <main className="table-screen">
      <Scene seats={[]}>
        <button type="button" className="big-plus" aria-label="פתיחת שולחן" aria-busy={busy || undefined} disabled={busy} onClick={open}><Icon name="plus" /></button>
        {nights.length === 0
          ? <FeltMessage low title="אין שולחן פעיל">{busy ? 'פותחים שולחן…' : 'הקישו + כדי לפתוח שולחן'}</FeltMessage>
          : <FeltMessage low title="שולחן חדש">{busy ? 'פותחים שולחן…' : 'הקישו + כדי לפתוח, או בחרו למעלה שולחן פעיל לצפייה'}</FeltMessage>}
      </Scene>
      <header className="table-head"><Scroller watch leaderboard={group ? { groupId: group } : undefined} /></header>
      {failure ? <Toast kind="error">{failure}</Toast> : error && <Toast kind="offline">אין חיבור. מה שמוצג עלול להיות ישן</Toast>}
    </main>
  )
}

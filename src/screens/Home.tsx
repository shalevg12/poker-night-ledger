import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { startTable } from '../data/tables'
import { LoadingScene } from '../table/Scene'
import { OfflineScene } from './LiveTable'

/** The app opens on a table: the last one used, or a new one if this phone has none. */
export function Home() {
  const nav = useNavigate()
  const [failed, setFailed] = useState<Error | null>(null)
  const open = useCallback(() => {
    setFailed(null)
    startTable().then((id) => nav(`/n/${id}`, { replace: true })).catch((e: Error) => setFailed(e))
  }, [nav])
  useEffect(open, [open])
  return failed ? <OfflineScene error={failed} onRetry={open} /> : <LoadingScene />
}

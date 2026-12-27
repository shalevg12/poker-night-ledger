import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { startTable } from '../data/tables'
import { LoadingScene } from '../table/Scene'
import { OfflineScene } from './LiveTable'

/** The app opens on a table: the last one used, or a new one if this phone has none. */
export function Home() {
  const nav = useNavigate()
  const [failed, setFailed] = useState(false)
  const open = useCallback(() => {
    setFailed(false)
    startTable().then((id) => nav(`/n/${id}`, { replace: true })).catch(() => setFailed(true))
  }, [nav])
  useEffect(open, [open])
  return failed ? <OfflineScene onRetry={open} /> : <LoadingScene />
}

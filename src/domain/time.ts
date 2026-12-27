/** Next occurrence of HH:MM strictly after `now`. */
export function nextOccurrence(hhmm: string, now: Date = new Date()): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
  return d
}

/** "1:12" style countdown, or null when over. */
export function countdownLabel(endsAt: Date, now: Date = new Date()): string | null {
  const ms = endsAt.getTime() - now.getTime()
  if (ms <= 0) return null
  const mins = Math.ceil(ms / 60000)
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`
}

const ACTIVE_MS = 24 * 3600_000

/** Open or being counted, and opened in the last 24 hours. An older one was forgotten. */
export function isActive(night: { status: string; created_at: string }, now: Date = new Date()): boolean {
  return night.status !== 'closed' && now.getTime() - Date.parse(night.created_at) < ACTIVE_MS
}

/** "20:41" in the phone's time zone. */
export function clock(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** A poker night runs past midnight, so its day ends at 06:00. */
const pokerDay = (d: Date) => new Date(d.getTime() - 6 * 3600_000).toDateString()

/** "היום" for tonight's table, else "18.12". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  return pokerDay(d) === pokerDay(now) ? 'היום' : `${d.getDate()}.${d.getMonth() + 1}`
}

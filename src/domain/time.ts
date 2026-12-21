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

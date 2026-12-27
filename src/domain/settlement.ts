import { chipsToAgorot, formatShekels } from './money'
import type { Agorot, Chips } from './types'

export type PlayerResult = { playerId: string; name: string; boughtIn: Agorot; cashOut: Agorot; net: Agorot }
export type Transfer = { from: string; to: string; amount: Agorot }

const collator = new Intl.Collator('he-IL')

export function computeResults(
  ratio: number,
  players: { id: string; name: string }[],
  buyIns: { playerId: string; agorot: Agorot }[],
  counts: Record<string, Chips>,
): PlayerResult[] {
  const out: PlayerResult[] = []
  for (const p of players) {
    const boughtIn = buyIns.filter((b) => b.playerId === p.id).reduce((s, b) => s + b.agorot, 0)
    const chips = counts[p.id] ?? 0
    if (boughtIn === 0 && chips === 0) continue
    const cashOut = chipsToAgorot(chips, ratio)
    out.push({ playerId: p.id, name: p.name, boughtIn, cashOut, net: cashOut - boughtIn })
  }
  return out.sort((a, b) => b.net - a.net || collator.compare(a.name, b.name))
}

export function minimizeTransfers(results: PlayerResult[]): Transfer[] {
  const byBiggest = (a: { amt: number; name: string }, b: { amt: number; name: string }) =>
    b.amt - a.amt || collator.compare(a.name, b.name)
  const debtors = results.filter((r) => r.net < 0).map((r) => ({ id: r.playerId, name: r.name, amt: -r.net }))
  const creditors = results.filter((r) => r.net > 0).map((r) => ({ id: r.playerId, name: r.name, amt: r.net }))
  const transfers: Transfer[] = []
  for (;;) {
    debtors.sort(byBiggest)
    creditors.sort(byBiggest)
    const d = debtors[0]
    const c = creditors[0]
    if (!d || !c || d.amt <= 0 || c.amt <= 0) break
    const amount = Math.min(d.amt, c.amt)
    transfers.push({ from: d.id, to: c.id, amount })
    d.amt -= amount
    c.amt -= amount
    if (d.amt === 0) debtors.shift()
    if (c.amt === 0) creditors.shift()
  }
  // Present grouped by debtor (biggest debt first), then by creditor (biggest win first).
  const rank = new Map(results.map((r, i) => [r.playerId, i]))
  const r = (id: string) => rank.get(id) ?? 0
  return transfers.sort((a, b) => r(b.from) - r(a.from) || r(a.to) - r(b.to))
}

/** Unicode isolate: keeps "+₪80" in order inside a Hebrew message. */
const ltr = (s: string) => `\u2066${s}\u2069`

export function shareText(nightName: string, dateLabel: string, results: PlayerResult[], transfers: Transfer[]): string {
  const name = (id: string) => results.find((r) => r.playerId === id)?.name ?? id
  const lines = [`🃏 ${nightName} · ${dateLabel}`, '', 'תוצאות:']
  for (const r of results) lines.push(`${r.name}: ${ltr(formatShekels(r.net, { signed: true }))}`)
  lines.push('', 'העברות:')
  if (transfers.length === 0) lines.push('אין העברות')
  for (const t of transfers) lines.push(`${name(t.from)} ← ${name(t.to)} ${formatShekels(t.amount)}`)
  return lines.join('\n')
}

export type Standing = { playerId: string; name: string; net: Agorot; nights: number; wins: number }

/** A "win" is the top positive net of a night; ties count for everyone tied. */
export function cumulativeStandings(nights: PlayerResult[][]): Standing[] {
  const map = new Map<string, Standing>()
  for (const night of nights) {
    const top = night.reduce((m, r) => Math.max(m, r.net), 0)
    for (const r of night) {
      const s = map.get(r.playerId) ?? { playerId: r.playerId, name: r.name, net: 0, nights: 0, wins: 0 }
      s.net += r.net
      s.nights += 1
      if (top > 0 && r.net === top) s.wins += 1
      map.set(r.playerId, s)
    }
  }
  return [...map.values()].sort((a, b) => b.net - a.net || collator.compare(a.name, b.name))
}

import { describe, it, expect } from 'vitest'
import { computeResults, minimizeTransfers, shareText } from '../../src/domain/settlement'

const players = [
  { id: 'shalev', name: 'שלו' },
  { id: 'dani', name: 'דני' },
  { id: 'avi', name: 'אבי' },
  { id: 'yossi', name: 'יוסי' },
]
const buyIns = [
  { playerId: 'shalev', agorot: 5000 },
  { playerId: 'shalev', agorot: 5000 },
  { playerId: 'dani', agorot: 10000 },
  { playerId: 'avi', agorot: 10000 },
  { playerId: 'yossi', agorot: 5000 },
]
const counts = { shalev: 1300, yossi: 900, avi: 800, dani: 500 }

describe('settlement', () => {
  const results = computeResults(10, players, buyIns, counts)

  it('computes nets sorted desc', () => {
    expect(results.map((r) => [r.playerId, r.net])).toEqual([
      ['yossi', 4000],
      ['shalev', 3000],
      ['avi', -2000],
      ['dani', -5000],
    ])
  })
  it('nets sum to zero', () => expect(results.reduce((s, r) => s + r.net, 0)).toBe(0))
  it('minimizes transfers', () => {
    expect(minimizeTransfers(results)).toEqual([
      { from: 'dani', to: 'yossi', amount: 4000 },
      { from: 'dani', to: 'shalev', amount: 1000 },
      { from: 'avi', to: 'shalev', amount: 2000 },
    ])
  })
  it('handles non-even cash-out exactly', () => {
    const r = computeResults(
      10,
      [{ id: 'a', name: 'א' }, { id: 'b', name: 'ב' }],
      [{ playerId: 'a', agorot: 5000 }, { playerId: 'b', agorot: 5000 }],
      { a: 765, b: 235 },
    )
    expect(r.find((x) => x.playerId === 'a')!.cashOut).toBe(7650)
    expect(r.find((x) => x.playerId === 'a')!.net).toBe(2650)
    expect(r.reduce((s, x) => s + x.net, 0)).toBe(0)
    const t = minimizeTransfers(r)
    expect(t).toEqual([{ from: 'b', to: 'a', amount: 2650 }])
  })
  it('returns no transfers when all even', () => {
    const r = computeResults(10, [{ id: 'a', name: 'א' }], [{ playerId: 'a', agorot: 5000 }], { a: 500 })
    expect(minimizeTransfers(r)).toEqual([])
  })
  it('omits a player with no buy-in and no chips', () => {
    const r = computeResults(10, [...players, { id: 'ghost', name: 'רוח' }], buyIns, { ...counts, ghost: 0 })
    expect(r.map((x) => x.playerId)).not.toContain('ghost')
  })
  it('keeps a player with chips but no buy-in', () => {
    const r = computeResults(10, [...players, { id: 'g', name: 'ג' }], buyIns, { ...counts, g: 100 })
    const g = r.find((x) => x.playerId === 'g')!
    expect(g.boughtIn).toBe(0)
    expect(g.net).toBe(1000)
  })
  it('share text has transfer line and night name', () => {
    const text = shareText('ערב חמישי', '21.12', results, minimizeTransfers(results))
    expect(text).toContain('דני ← יוסי ₪40')
    expect(text).toContain('ערב חמישי')
    // signed amounts are isolated so the sign stays on the left in a Hebrew chat
    expect(text).toContain('יוסי: \u2066+₪40\u2069')
  })
})

import { cumulativeStandings } from '../../src/domain/settlement'
describe('cumulativeStandings', () => {
  const r = (playerId: string, name: string, net: number) => ({ playerId, name, boughtIn: 0, cashOut: 0, net })
  it('aggregates nets, nights and wins across nights', () => {
    const out = cumulativeStandings([
      [r('a', 'א', 4000), r('b', 'ב', -4000)],
      [r('b', 'ב', 1000), r('a', 'א', -1000), r('c', 'ג', 0)],
    ])
    expect(out.map((x) => [x.playerId, x.net, x.nights, x.wins])).toEqual([
      ['a', 3000, 2, 1],
      ['c', 0, 1, 0],
      ['b', -3000, 2, 1],
    ])
  })
  it('counts ties for first as wins for all tied', () => {
    const out = cumulativeStandings([[r('a', 'א', 1000), r('b', 'ב', 1000), r('c', 'ג', -2000)]])
    expect(out.filter((x) => x.wins === 1).map((x) => x.playerId).sort()).toEqual(['a', 'b'])
  })
})

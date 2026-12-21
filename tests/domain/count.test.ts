import { describe, it, expect } from 'vitest'
import { countStatus } from '../../src/domain/count'

const base = { shalev: 1300, yossi: 900, dani: 500, avi: 760 }
describe('countStatus', () => {
  it('short', () => {
    expect(countStatus(3500, base)).toEqual({ counted: 3460, expected: 3500, diff: -40, balanced: false, missingPlayers: [] })
  })
  it('balanced', () => expect(countStatus(3500, { ...base, avi: 800 }).balanced).toBe(true))
  it('missing', () => {
    const s = countStatus(3500, { ...base, avi: null })
    expect(s.missingPlayers).toEqual(['avi'])
    expect(s.balanced).toBe(false)
  })
  it('over', () => expect(countStatus(3500, { ...base, avi: 860 }).diff).toBe(60))
})

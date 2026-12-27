import { describe, it, expect } from 'vitest'
import { dayLabel, isActive } from '../../src/domain/time'

describe('dayLabel', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString()
  it('says היום for a table opened this evening', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 18, 23))).toBe('היום'))
  it('still says היום after midnight', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 19, 2))).toBe('היום'))
  it('shows the date from the next morning on', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 19, 9))).toBe('18.12'))
})

describe('isActive', () => {
  const now = new Date('2026-12-27T20:00:00Z')
  it.each([
    ['open', '2026-12-27T19:00:00Z', true],
    ['counting', '2026-12-26T20:01:00Z', true],
    ['open', '2026-12-26T20:00:00Z', false],
    ['counting', '2026-12-26T19:00:00Z', false],
    ['closed', '2026-12-27T19:00:00Z', false],
  ])('%s since %s: %s', (status, created_at, active) => expect(isActive({ status, created_at }, now)).toBe(active))
})

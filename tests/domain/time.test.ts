import { describe, it, expect } from 'vitest'
import { dayLabel } from '../../src/domain/time'

describe('dayLabel', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString()
  it('says היום for a table opened this evening', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 18, 23))).toBe('היום'))
  it('still says היום after midnight', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 19, 2))).toBe('היום'))
  it('shows the date from the next morning on', () => expect(dayLabel(at(18, 20), new Date(2026, 11, 19, 9))).toBe('18.12'))
})

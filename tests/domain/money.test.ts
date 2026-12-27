import { describe, it, expect } from 'vitest'
import { shekelsToChips, chipsToAgorot, formatShekels, formatChips } from '../../src/domain/money'

describe('money', () => {
  it('converts shekels to chips', () => expect(shekelsToChips(50, 10)).toBe(500))
  it('converts chips to exact agorot', () => {
    expect(chipsToAgorot(765, 10)).toBe(7650)
    expect(chipsToAgorot(1, 100)).toBe(1)
  })
  it('formats shekels', () => {
    expect(formatShekels(5000)).toBe('₪50')
    expect(formatShekels(7650)).toBe('₪76.50')
    expect(formatShekels(4000, { signed: true })).toBe('+₪40')
    expect(formatShekels(-2000, { signed: true })).toBe('−₪20')
  })
  it('formats chips', () => expect(formatChips(3500)).toBe('3,500'))
})

import { parseShekels } from '../../src/domain/money'
describe('parseShekels', () => {
  it.each([['30', 3000], ['30.5', 3050], ['30,05', 3005], ['0', 0], ['', null], ['.', null], ['3.123', null], ['-5', null]])('%s', (s, a) => expect(parseShekels(s)).toBe(a))
})

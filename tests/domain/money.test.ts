import { describe, it, expect } from 'vitest'
import { shekelsToChips, chipsToAgorot, formatShekels, formatChips } from '../../src/domain/money'

describe('money', () => {
  it('converts shekels to chips', () => expect(shekelsToChips(50, 10)).toBe(500))
  it('converts chips to exact agorot', () => {
    expect(chipsToAgorot(765, 10)).toBe(7650)
    expect(chipsToAgorot(1, 100)).toBe(1)
  })
  it('formats shekels', () => {
    expect(formatShekels(5000)).toBe('50 ₪')
    expect(formatShekels(7650)).toBe('76.50 ₪')
    expect(formatShekels(4000, { signed: true })).toBe('+40 ₪')
    expect(formatShekels(-2000, { signed: true })).toBe('−20 ₪')
  })
  it('formats chips', () => expect(formatChips(3500)).toBe('3,500'))
})

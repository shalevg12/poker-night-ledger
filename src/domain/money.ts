import type { Agorot, Chips } from './types'

export type { Agorot, Chips }

export function shekelsToChips(shekels: number, ratio: number): Chips {
  return Math.round(shekels * ratio)
}

/** Exact: chips * 100 / ratio. Ratios 5/10/20/100 always yield integers. */
export function chipsToAgorot(chips: Chips, ratio: number): Agorot {
  return (chips * 100) / ratio
}

const MINUS = '\u2212'

export function formatShekels(agorot: Agorot, opts: { signed?: boolean } = {}): string {
  const abs = Math.abs(agorot)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  let body = whole.toLocaleString('he-IL')
  if (frac !== 0) body += '.' + String(frac).padStart(2, '0')
  body += ' ₪'
  if (opts.signed) {
    if (agorot > 0) return '+' + body
    if (agorot < 0) return MINUS + body
  } else if (agorot < 0) {
    return MINUS + body
  }
  return body
}

export function formatChips(chips: Chips): string {
  return chips.toLocaleString('he-IL')
}

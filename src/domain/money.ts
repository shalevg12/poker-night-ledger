import type { Agorot, Chips } from './types'

export type { Agorot, Chips }

export function shekelsToChips(shekels: number, ratio: number): Chips {
  return Math.round(shekels * ratio)
}

/** Exact: chips * 100 / ratio. Ratios 5/10/20/100 always yield integers. */
export function chipsToAgorot(chips: Chips, ratio: number): Agorot {
  return (chips * 100) / ratio
}

/** "30", "30.5" or "30,50" in shekels; null for anything else. */
export function parseShekels(s: string): Agorot | null {
  const m = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(s.trim())
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null
}

const MINUS = '\u2212'

/** The ₪ comes first and the sign before it: ₪50, +₪80, −₪25. In Hebrew text show it through <Money>, which keeps that order. */
export function formatShekels(agorot: Agorot, opts: { signed?: boolean } = {}): string {
  const abs = Math.abs(agorot)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  let body = '₪' + whole.toLocaleString('he-IL')
  if (frac !== 0) body += '.' + String(frac).padStart(2, '0')
  if (agorot < 0) return MINUS + body
  return opts.signed && agorot > 0 ? '+' + body : body
}

export function formatChips(chips: Chips): string {
  return chips.toLocaleString('he-IL')
}

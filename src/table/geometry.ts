/** Positions on the 375×812 scene, as percentages of it. Seat 0 is top centre, then clockwise. */
const W = 375
const H = 812
const pct = (x: number, y: number) => ({ x: (x / W) * 100, y: (y / H) * 100 })

/** Centre-x and top of each 72px-wide seat. */
export const SEATS = [
  [152, 183], [238, 199], [299, 271], [299, 375], [288, 487], [15, 487], [4, 375], [4, 271], [66, 199],
].map(([x, y]) => pct(x + 36, y))

/** Centre of the chips in front of each seat. */
export const STACKS = [
  [188, 283], [240, 300], [272, 330], [284, 402], [258, 462], [117, 462], [91, 402], [103, 330], [136, 300],
].map(([x, y]) => pct(x, y))

export const BANK = pct(188, 359)

/** Chip art grows with the number of buy-ins; widths are in scene percent. */
export function stackArt(buyIns: number): { src: string; width: string } | null {
  if (buyIns <= 0) return null
  const n = Math.min(buyIns, 3)
  return { src: `/assets/table/stack${n}.png`, width: `${((n === 1 ? 22 : 36) / W) * 100}%` }
}

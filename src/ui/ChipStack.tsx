export type ChipColor = 'gold' | 'red' | 'black'
export const DEFAULT_CHIPS: ChipColor[] = ['gold', 'red', 'gold', 'black', 'gold', 'red', 'gold']

export function ChipStack({ colors = DEFAULT_CHIPS, scale = 1 }: { colors?: ChipColor[]; scale?: number }) {
  return (
    <div className="chip-stack" style={{ transform: `scale(${scale})`, transformOrigin: 'bottom center' }} data-testid="chip-stack">
      {colors.map((c, i) => (
        <span key={i} className={`chip ${c}`} data-testid="chip" />
      ))}
    </div>
  )
}

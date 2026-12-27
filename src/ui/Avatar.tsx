export const AVATAR_GRADIENTS: [string, string][] = [
  ['#b07a1e', '#6e450c'],
  ['#3e78c9', '#1c3a7c'],
  ['#c9473f', '#7c1c1c'],
  ['#2a8f54', '#125434'],
  ['#8c50c4', '#512282'],
  ['#c06124', '#7a390d'],
  ['#1b8886', '#0b5453'],
  ['#bc4c84', '#7c1d4b'],
  ['#667684', '#39444f'],
]

export function Avatar({ initial, colorIndex, size = 40, glow = false }: { initial: string; colorIndex: number; size?: number; glow?: boolean }) {
  const n = AVATAR_GRADIENTS.length
  const [a, b] = AVATAR_GRADIENTS[((colorIndex % n) + n) % n]
  return (
    <span
      className={glow ? 'avatar glow' : 'avatar'}
      data-color={a}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), background: `linear-gradient(135deg, ${a} 14.286%, ${b} 85.714%)` }}
    >
      {initial}
    </span>
  )
}

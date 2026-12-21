export const AVATAR_GRADIENTS: [string, string][] = [
  ['#E9C46A', '#9C6B1E'], // ש
  ['#7FB8FF', '#2A4E9C'], // ד
  ['#FF8A80', '#9C2A2A'], // א
  ['#9BE7B0', '#1F7A45'], // י
  ['#D7A8FF', '#6B2FA3'],
  ['#FFB27A', '#A8541A'],
  ['#7FE3E0', '#1B7A78'],
  ['#F4A3C9', '#9C2A62'],
]

export function Avatar({ initial, colorIndex, size = 40, glow = false }: { initial: string; colorIndex: number; size?: number; glow?: boolean }) {
  const [a, b] = AVATAR_GRADIENTS[((colorIndex % 8) + 8) % 8]
  return (
    <span
      className="avatar"
      data-color={a}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        background: `linear-gradient(135deg, ${a}, ${b})`,
        boxShadow: glow ? `0 0 18px ${a}` : undefined,
      }}
    >
      {initial}
    </span>
  )
}

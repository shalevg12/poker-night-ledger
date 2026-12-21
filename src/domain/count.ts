import type { Chips } from './types'

export type CountStatus = {
  counted: Chips
  expected: Chips
  diff: Chips
  balanced: boolean
  missingPlayers: string[]
}

export function countStatus(expected: Chips, counts: Record<string, Chips | null>): CountStatus {
  let counted = 0
  const missingPlayers: string[] = []
  for (const [id, v] of Object.entries(counts)) {
    if (v === null) missingPlayers.push(id)
    else counted += v
  }
  const diff = counted - expected
  return { counted, expected, diff, balanced: missingPlayers.length === 0 && diff === 0, missingPlayers }
}

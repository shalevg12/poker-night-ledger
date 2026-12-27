import type { BuyIn, NightData, Player, Seat } from '../data/api'

export type Person = { player: Player; seat: Seat; buyIns: BuyIn[]; agorot: number }

/** Everyone in the night: seats 0-8 in order, then players without a seat. Buy-ins are oldest first. */
export function peopleOf({ players, seats, buyIns }: Pick<NightData, 'players' | 'seats' | 'buyIns'>): Person[] {
  const order = (s: Seat) => s.seat_index ?? 99
  return [...seats]
    .sort((a, b) => order(a) - order(b))
    .flatMap((seat) => {
      const player = players.find((p) => p.id === seat.player_id)
      if (!player) return []
      const own = buyIns.filter((b) => b.player_id === player.id).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      return [{ player, seat, buyIns: own, agorot: own.reduce((t, b) => t + b.agorot, 0) }]
    })
}

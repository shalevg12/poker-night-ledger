export type ParticipantSeat = { playerId: string; token: string }

const key = (nightId: string) => `pnl:seat:${nightId}`

/** The seat this phone took through an invite link, per night. */
export const participantSeat = {
  get(nightId: string): ParticipantSeat | null {
    try { return JSON.parse(localStorage.getItem(key(nightId)) ?? 'null') } catch { return null }
  },
  set(nightId: string, seat: ParticipantSeat): void {
    localStorage.setItem(key(nightId), JSON.stringify(seat))
  },
  clear(nightId: string): void {
    localStorage.removeItem(key(nightId))
  },
}

import { supabase } from './supabase'
import { adminToken, hostToken, recoveryCode as savedCode } from './hostToken'
import { participantSeat } from './participantSeat'
import type { Agorot, Chips } from '../domain/types'

export type Group = { id: string; name: string }
export type Player = { id: string; group_id: string; name: string; color_index: number }
export type NightStatus = 'open' | 'counting' | 'closed'
export type Night = {
  id: string
  group_id: string
  name: string
  ratio: number
  default_buyin_agorot: Agorot
  ends_at: string | null
  status: NightStatus
  created_at: string
}
export type BuyIn = { id: string; night_id: string; player_id: string; agorot: Agorot; created_at: string }
export type Count = { night_id: string; player_id: string; chips: Chips }
/** seat_index is 0-8; null for players beyond the 9th in a night created with a longer list. */
export type Seat = { player_id: string; seat_index: number | null; joined_at: string; left_at?: string | null }
/** Someone who left the table: the chips they left with and, optionally, a transfer they already made or received. */
export type CashOut = {
  id: string
  night_id: string
  player_id: string
  chips: Chips
  pay_from: string | null
  pay_to: string | null
  pay_agorot: Agorot | null
  created_at: string
}
export type NightData = { night: Night; players: Player[]; seats: Seat[]; buyIns: BuyIn[]; counts: Count[]; cashOuts: CashOut[] }

async function rpc<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args)
  if (error) {
    // The admin code was changed, which signs every admin out.
    if (error.message === 'forbidden' && adminToken.get() && Object.values(args).includes(adminToken.get())) adminToken.clear()
    throw new Error(error.message)
  }
  return data as T
}

function tokenFor(groupId: string): string {
  const t = adminToken.get() ?? hostToken.get(groupId)
  if (!t) throw new Error('forbidden')
  return t
}

async function groupOfNight(nightId: string): Promise<string> {
  const { data, error } = await supabase().from('nights').select('group_id').eq('id', nightId).single()
  if (error) throw new Error(error.message)
  return data.group_id
}

export async function createGroup(name: string, players: string[]) {
  const rows = await rpc<{ group_id: string; host_token: string; recovery_code: string }[]>('create_group', {
    p_name: name,
    p_players: players,
  })
  const r = rows[0]
  hostToken.set(r.group_id, r.host_token)
  return { groupId: r.group_id, recoveryCode: r.recovery_code }
}

export async function claimHost(groupId: string, recoveryCode: string): Promise<void> {
  const token = await rpc<string | null>('claim_host', { p_group_id: groupId, p_recovery_code: recoveryCode })
  if (!token) throw new Error('forbidden')
  hostToken.set(groupId, token)
  savedCode.set(groupId, recoveryCode)
}

/** System admin: throws 'forbidden' for a wrong code, or after too many of them. */
export async function claimAdmin(code: string): Promise<void> {
  const token = await rpc<string | null>('claim_admin', { p_code: code })
  if (!token) throw new Error('forbidden')
  adminToken.set(token)
}

/** System admin: deletes the night in any status, with its buy-ins and counts. */
export async function deleteNight(nightId: string): Promise<void> {
  const token = adminToken.get()
  if (!token) throw new Error('forbidden')
  await rpc('delete_night', { p_admin_token: token, p_night_id: nightId })
}

export async function createNight(a: {
  groupId: string
  name: string
  ratio: number
  defaultBuyinAgorot: Agorot
  endsAt: Date | null
  playerIds: string[]
}): Promise<string> {
  return rpc<string>('create_night', {
    p_host_token: tokenFor(a.groupId),
    p_group_id: a.groupId,
    p_name: a.name,
    p_ratio: a.ratio,
    p_default_buyin_agorot: a.defaultBuyinAgorot,
    p_ends_at: a.endsAt?.toISOString() ?? null,
    p_player_ids: a.playerIds,
  })
}

export async function addBuyIn(nightId: string, playerId: string, agorot: Agorot): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('add_buy_in', { p_host_token: token, p_night_id: nightId, p_player_id: playerId, p_agorot: agorot })
}

export async function setCount(nightId: string, playerId: string, chips: Chips): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('set_count', { p_host_token: token, p_night_id: nightId, p_player_id: playerId, p_chips: chips })
}

export async function setNightStatus(nightId: string, status: NightStatus): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('set_night_status', { p_host_token: token, p_night_id: nightId, p_status: status })
}

/** Admin: seat someone and record the default buy-in. Returns the player id. */
export async function seatPlayer(nightId: string, seatIndex: number, name: string): Promise<string> {
  const token = tokenFor(await groupOfNight(nightId))
  return rpc<string>('seat_player', { p_host_token: token, p_night_id: nightId, p_seat_index: seatIndex, p_name: name })
}

export async function renameNight(nightId: string, name: string): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('rename_night', { p_host_token: token, p_night_id: nightId, p_name: name })
}

export async function updateNightSettings(
  nightId: string,
  s: { ratio: number; defaultBuyinAgorot: Agorot; endsAt: Date | null },
): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('update_night_settings', {
    p_host_token: token,
    p_night_id: nightId,
    p_ratio: s.ratio,
    p_default_buyin_agorot: s.defaultBuyinAgorot,
    p_ends_at: s.endsAt?.toISOString() ?? null,
  })
}

/** Admin correction: also deletes the player's buy-ins and count for this night. */
export async function removePlayerFromNight(nightId: string, playerId: string): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('remove_player_from_night', { p_host_token: token, p_night_id: nightId, p_player_id: playerId })
}

export async function renamePlayer(groupId: string, playerId: string, name: string): Promise<void> {
  await rpc('rename_player', { p_host_token: tokenFor(groupId), p_player_id: playerId, p_name: name })
}

export async function undoBuyIn(nightId: string, buyInId: string): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('undo_buy_in', { p_host_token: token, p_buy_in_id: buyInId })
}

/** Admin: the link friends open to join. Carries the invite code, never the host token. */
export async function inviteUrl(nightId: string, origin: string = window.location.origin): Promise<string> {
  const token = tokenFor(await groupOfNight(nightId))
  const code = await rpc<string>('get_invite_code', { p_host_token: token, p_night_id: nightId })
  return `${origin}/n/${nightId}?i=${encodeURIComponent(code)}`
}

/** Participant: sit down using the invite code from the link. This phone then owns the seat. */
export async function seatSelf(nightId: string, inviteCode: string, seatIndex: number, name: string): Promise<string> {
  const rows = await rpc<{ player_id: string; participant_token: string }[]>('seat_self', {
    p_invite_code: inviteCode,
    p_night_id: nightId,
    p_seat_index: seatIndex,
    p_name: name,
  })
  const r = rows[0]
  participantSeat.set(nightId, { playerId: r.player_id, token: r.participant_token })
  return r.player_id
}

/** Participant: re-buy for their own seat, at the night's default amount. */
export async function selfBuyIn(nightId: string): Promise<void> {
  const seat = participantSeat.get(nightId)
  if (!seat) throw new Error('forbidden')
  await rpc('self_buy_in', { p_participant_token: seat.token, p_night_id: nightId })
}

export type Payment = { from: string; to: string; amount: Agorot }
const payArgs = (p: Payment | null) => ({ p_pay_from: p?.from ?? null, p_pay_to: p?.to ?? null, p_pay_agorot: p?.amount ?? null })

/** Participant: get up from the table, at once. */
export async function leaveSelf(nightId: string, chips: Chips, payment: Payment | null): Promise<void> {
  const seat = participantSeat.get(nightId)
  if (!seat) throw new Error('forbidden')
  await rpc('leave_self', { p_participant_token: seat.token, p_night_id: nightId, p_chips: chips, ...payArgs(payment) })
}

/** Admin: get any player up from the table. */
export async function standUpPlayer(nightId: string, playerId: string, chips: Chips, payment: Payment | null): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('stand_up_player', { p_host_token: token, p_night_id: nightId, p_player_id: playerId, p_chips: chips, ...payArgs(payment) })
}

/** Admin: undo a leave and its payment. The player sits again. */
export async function cancelLeave(nightId: string, cashOutId: string): Promise<void> {
  const token = tokenFor(await groupOfNight(nightId))
  await rpc('cancel_leave', { p_host_token: token, p_cash_out_id: cashOutId })
}

/** Throws 'not_found' for an unknown or malformed night id. */
export async function loadNight(nightId: string): Promise<NightData> {
  const sb = supabase()
  const { data: night, error } = await sb.from('nights').select('*').eq('id', nightId).single()
  if (error) throw new Error(['PGRST116', '22P02'].includes(error.code) ? 'not_found' : error.message)
  const [np, bi, co, out] = await Promise.all([
    sb.from('night_players').select('player_id,seat_index,joined_at,left_at').eq('night_id', nightId),
    sb.from('buy_ins').select('*').eq('night_id', nightId).order('created_at'),
    sb.from('counts').select('*').eq('night_id', nightId),
    sb.from('cash_outs').select('*').eq('night_id', nightId).order('created_at'),
  ])
  const seats: Seat[] = np.data ?? []
  const ids = seats.map((r) => r.player_id)
  const pl = await sb.from('players').select('*').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('color_index')
  // A partial answer would show wrong money, so fail as a whole.
  const failed = np.error ?? bi.error ?? co.error ?? out.error ?? pl.error
  if (failed) throw new Error(failed.message)
  return { night, players: pl.data ?? [], seats, buyIns: bi.data ?? [], counts: co.data ?? [], cashOuts: out.data ?? [] }
}

/** Everyone's tables that haven't ended, newest first. The caller drops those older than a day (see isActive). */
export async function loadActiveNights(): Promise<Night[]> {
  const since = new Date(Date.now() - 25 * 3600_000).toISOString() // an hour of slack for a phone's clock
  const { data, error } = await supabase().from('nights').select('*').in('status', ['open', 'counting']).gte('created_at', since).order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data
}

export async function loadGroup(groupId: string): Promise<{ group: Group; players: Player[]; nights: Night[] }> {
  const sb = supabase()
  const [g, p, n] = await Promise.all([
    sb.from('groups').select('id,name').eq('id', groupId).single(),
    sb.from('players').select('*').eq('group_id', groupId).order('color_index'),
    sb.from('nights').select('*').eq('group_id', groupId).order('created_at', { ascending: false }),
  ])
  if (g.error) throw new Error(g.error.message)
  return { group: g.data, players: p.data ?? [], nights: n.data ?? [] }
}

export type GroupHistory = { group: Group; players: Player[]; nights: Night[]; buyIns: BuyIn[]; counts: Count[]; cashOuts: CashOut[] }

/** Group with all of its nights plus the buy-ins/counts of closed nights (for standings). */
export async function loadGroupHistory(groupId: string): Promise<GroupHistory> {
  const { group, players, nights } = await loadGroup(groupId)
  const closed = nights.filter((n) => n.status === 'closed').map((n) => n.id)
  if (closed.length === 0) return { group, players, nights, buyIns: [], counts: [], cashOuts: [] }
  const sb = supabase()
  const [bi, co, out] = await Promise.all([
    sb.from('buy_ins').select('*').in('night_id', closed),
    sb.from('counts').select('*').in('night_id', closed),
    sb.from('cash_outs').select('*').in('night_id', closed),
  ])
  const failed = bi.error ?? co.error ?? out.error
  if (failed) throw new Error(failed.message)
  return { group, players, nights, buyIns: bi.data ?? [], counts: co.data ?? [], cashOuts: out.data ?? [] }
}

import { supabase } from './supabase'
import { hostToken } from './hostToken'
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
export type NightData = { night: Night; players: Player[]; buyIns: BuyIn[]; counts: Count[] }

async function rpc<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

function tokenFor(groupId: string): string {
  const t = hostToken.get(groupId)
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
}

export async function addPlayer(groupId: string, name: string): Promise<string> {
  return rpc<string>('add_player', { p_host_token: tokenFor(groupId), p_group_id: groupId, p_name: name })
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

export async function loadNight(nightId: string): Promise<NightData> {
  const sb = supabase()
  const { data: night, error } = await sb.from('nights').select('*').eq('id', nightId).single()
  if (error) throw new Error(error.message)
  const [np, bi, co] = await Promise.all([
    sb.from('night_players').select('player_id').eq('night_id', nightId),
    sb.from('buy_ins').select('*').eq('night_id', nightId).order('created_at'),
    sb.from('counts').select('*').eq('night_id', nightId),
  ])
  const ids = (np.data ?? []).map((r) => r.player_id)
  const pl = await sb.from('players').select('*').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('color_index')
  return { night, players: pl.data ?? [], buyIns: bi.data ?? [], counts: co.data ?? [] }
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

export type GroupHistory = { group: Group; players: Player[]; nights: Night[]; buyIns: BuyIn[]; counts: Count[] }

/** Group with all of its nights plus the buy-ins/counts of closed nights (for standings). */
export async function loadGroupHistory(groupId: string): Promise<GroupHistory> {
  const { group, players, nights } = await loadGroup(groupId)
  const closed = nights.filter((n) => n.status === 'closed').map((n) => n.id)
  if (closed.length === 0) return { group, players, nights, buyIns: [], counts: [] }
  const sb = supabase()
  const [bi, co] = await Promise.all([
    sb.from('buy_ins').select('*').in('night_id', closed),
    sb.from('counts').select('*').in('night_id', closed),
  ])
  return { group, players, nights, buyIns: bi.data ?? [], counts: co.data ?? [] }
}

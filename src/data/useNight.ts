import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadNight, type BuyIn, type CashOut, type Count, type Night, type NightData, type Player } from './api'
import { supabase } from './supabase'
import { canManage } from './hostToken'
import { chipsToAgorot } from '../domain/money'
import type { Agorot, Chips } from '../domain/types'

export type LastBuyIn = { id: string; playerId: string; agorot: Agorot; at: string }
type State = Omit<NightData, 'night'> & { night: Night | null; lastBuyIn?: LastBuyIn }
type Change = (s: State) => State
type RowEvent = { eventType: string; new: unknown; old?: unknown }

const EMPTY: State = { night: null, players: [], seats: [], buyIns: [], counts: [], cashOuts: [] }
/** How often to re-read while live updates are down. */
const POLL_MS = 10_000

export function useNight(nightId: string) {
  const [s, setS] = useState<State>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [offline, setOffline] = useState(false)
  const alive = useRef(true)
  const lastLoad = useRef(0)
  // Live changes in arrival order. Those that arrive during a load are replayed on top of its result.
  const changes = useRef<Change[]>([])

  const apply = useCallback((change: Change) => {
    changes.current.push(change)
    setS((prev) => withLastBuyIn(prev, change(prev)))
  }, [])

  const latest = useRef<Promise<void>>(Promise.resolve())
  const read = useCallback(async (): Promise<void> => {
    const load = ++lastLoad.current
    const from = changes.current.length
    try {
      const d = await loadNight(nightId)
      if (!alive.current) return
      if (load !== lastLoad.current) return latest.current // a newer read is on its way
      const missed = changes.current.slice(from)
      changes.current = []
      setS((prev) => withLastBuyIn(prev, missed.reduce((acc, c) => c(acc), { ...d, seats: d.seats ?? [], cashOuts: d.cashOuts ?? [] } as State)))
      setError(null)
      setOffline(false)
    } catch (e) {
      if (!alive.current) return
      if (load !== lastLoad.current) return latest.current
      if ((e as Error).message === 'not_found') setError(e as Error)
      else setOffline(true)
    }
    setLoading(false)
  }, [nightId])
  /** Resolves once the screen shows data at least as new as this call, or the read failed. */
  const reload = useCallback(() => (latest.current = read()), [read])

  useEffect(() => {
    alive.current = true
    changes.current = []
    setS(EMPTY)
    setLoading(true)
    setError(null)
    void reload()

    const onBuyIn = (p: RowEvent) => {
      if (p.eventType === 'DELETE') {
        const { id } = p.old as BuyIn
        apply((prev) => ({ ...prev, buyIns: prev.buyIns.filter((b) => b.id !== id) }))
      } else if (p.eventType === 'INSERT') {
        const row = p.new as BuyIn
        apply((prev) => (prev.buyIns.some((b) => b.id === row.id) ? prev : { ...prev, buyIns: [...prev.buyIns, row] }))
      }
    }
    const onCount = (p: RowEvent) => {
      const row = (p.eventType === 'DELETE' ? p.old : p.new) as Count
      if (row.night_id !== nightId) return
      apply((prev) => {
        const rest = prev.counts.filter((c) => c.player_id !== row.player_id)
        return { ...prev, counts: p.eventType === 'DELETE' ? rest : [...rest, row] }
      })
    }
    const onSeat = (p: RowEvent) => {
      if (p.eventType !== 'DELETE') {
        void reload() // the row has no name; read it together with the player
        return
      }
      const row = p.old as { night_id: string; player_id: string }
      if (row.night_id !== nightId) return
      apply((prev) => ({
        ...prev,
        seats: prev.seats.filter((x) => x.player_id !== row.player_id),
        players: prev.players.filter((x) => x.id !== row.player_id),
      }))
    }
    const onCashOut = (p: RowEvent) => {
      if (p.eventType !== 'DELETE') void reload() // the seat changed with it
      else apply((prev) => ({ ...prev, cashOuts: prev.cashOuts.filter((c) => c.id !== (p.old as CashOut).id) }))
    }
    const onNight = (p: RowEvent) => {
      if (p.eventType !== 'DELETE') apply((prev) => ({ ...prev, night: p.new as Night }))
      else if ((p.old as Night).id === nightId) void reload() // deleted by the system admin
    }

    let live = false
    let wasLive = false
    const sb = supabase()
    const filter = `night_id=eq.${nightId}`
    const ch = sb.channel(`night:${nightId}`)
    // DELETE events can't be filtered and carry only the primary key.
    for (const [table, handler] of [['buy_ins', onBuyIn], ['counts', onCount], ['night_players', onSeat], ['cash_outs', onCashOut]] as const) {
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, handler)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, handler)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, handler)
    }
    ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'nights', filter: `id=eq.${nightId}` }, onNight)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'nights' }, onNight)
      .subscribe((status: string) => {
        live = status === 'SUBSCRIBED'
        if (live && wasLive) void reload() // reconnected: catch up on what was missed
        wasLive ||= live
      })

    const poll = setInterval(() => { if (!live && !document.hidden) void reload() }, POLL_MS)
    const wake = () => { if (!document.hidden) void reload() }
    const lost = () => setOffline(true)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('offline', lost)

    return () => {
      alive.current = false
      clearInterval(poll)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', lost)
      void sb.removeChannel(ch)
    }
  }, [nightId, reload, apply])

  // Renames. `players` has no night_id, so this waits until the group is known.
  const groupId = s.night?.group_id
  useEffect(() => {
    if (!groupId) return
    const sb = supabase()
    const ch = sb
      .channel(`players:${nightId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'players', filter: `group_id=eq.${groupId}` }, (p: RowEvent) => {
        const row = p.new as Player
        apply((prev) => ({ ...prev, players: prev.players.map((x) => (x.id === row.id ? row : x)) }))
      })
      .subscribe()
    return () => { void sb.removeChannel(ch) }
  }, [groupId, nightId, apply])

  // What is on the table now: everything bought, less what players left with.
  const { bankAgorot, bankChips } = useMemo((): { bankAgorot: Agorot; bankChips: Chips } => {
    if (!s.night) return { bankAgorot: 0, bankChips: 0 }
    const bought = s.buyIns.reduce((t, b) => t + b.agorot, 0)
    const bankChips = (bought * s.night.ratio) / 100 - s.cashOuts.reduce((t, c) => t + c.chips, 0)
    return { bankChips, bankAgorot: chipsToAgorot(bankChips, s.night.ratio) }
  }, [s.night, s.buyIns, s.cashOuts])
  const isHost = !!s.night && canManage(s.night.group_id)

  return { ...s, isHost, bankAgorot, bankChips, loading, error, offline, reload }
}

/** Marks the newest buy-in that wasn't on screen before. The first load marks nothing. */
function withLastBuyIn(prev: State, next: State): State {
  if (!prev.night) return { ...next, lastBuyIn: undefined }
  const known = new Set(prev.buyIns.map((b) => b.id))
  const b = next.buyIns.filter((x) => !known.has(x.id)).at(-1)
  return { ...next, lastBuyIn: b ? { id: b.id, playerId: b.player_id, agorot: b.agorot, at: b.created_at } : prev.lastBuyIn }
}

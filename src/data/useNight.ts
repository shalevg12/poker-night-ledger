import { useEffect, useMemo, useState } from 'react'
import { loadNight, type BuyIn, type Count, type Night, type Player } from './api'
import { supabase } from './supabase'
import { hostToken } from './hostToken'
import type { Agorot, Chips } from '../domain/types'

export type LastBuyIn = { playerId: string; agorot: Agorot; at: string }

type State = { night: Night | null; players: Player[]; buyIns: BuyIn[]; counts: Count[]; lastBuyIn?: LastBuyIn }

export function useNight(nightId: string) {
  const [s, setS] = useState<State>({ night: null, players: [], buyIns: [], counts: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    loadNight(nightId)
      .then((d) => {
        if (!alive) return
        setS((prev) => ({
          ...prev,
          night: d.night,
          players: d.players,
          // keep any realtime rows that arrived while loading
          buyIns: [...d.buyIns, ...prev.buyIns.filter((b) => !d.buyIns.some((x) => x.id === b.id))],
          counts: d.counts,
        }))
        setLoading(false)
      })
      .catch((e: Error) => {
        if (!alive) return
        setError(e)
        setLoading(false)
      })

    const sb = supabase()
    const filter = `night_id=eq.${nightId}`
    const ch = sb
      .channel(`night:${nightId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'buy_ins', filter }, (p: { eventType: string; new: unknown }) => {
        if (p.eventType !== 'INSERT') return
        const row = p.new as BuyIn
        setS((prev) =>
          prev.buyIns.some((b) => b.id === row.id)
            ? prev
            : { ...prev, buyIns: [...prev.buyIns, row], lastBuyIn: { playerId: row.player_id, agorot: row.agorot, at: row.created_at } },
        )
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'counts', filter }, (p: { eventType: string; new: unknown }) => {
        const row = p.new as Count
        setS((prev) => ({ ...prev, counts: [...prev.counts.filter((c) => c.player_id !== row.player_id), row] }))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nights', filter: `id=eq.${nightId}` }, (p: { eventType: string; new: unknown }) => {
        setS((prev) => ({ ...prev, night: p.new as Night }))
      })
      .subscribe()

    return () => {
      alive = false
      void sb.removeChannel(ch)
    }
  }, [nightId])

  const bankAgorot = useMemo(() => s.buyIns.reduce((t, b) => t + b.agorot, 0), [s.buyIns])
  const bankChips: Chips = s.night ? (bankAgorot * s.night.ratio) / 100 : 0
  const isHost = !!s.night && !!hostToken.get(s.night.group_id)

  return { night: s.night, players: s.players, buyIns: s.buyIns, counts: s.counts, isHost, bankAgorot, bankChips, lastBuyIn: s.lastBuyIn, loading, error }
}

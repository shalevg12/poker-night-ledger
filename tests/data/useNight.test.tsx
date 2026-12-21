import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

type Handler = (p: { eventType: string; new: Record<string, unknown> }) => void
const handlers: Record<string, Handler> = {}
const channel = {
  on: vi.fn((_t: string, cfg: { table: string }, cb: Handler) => {
    handlers[cfg.table] = cb
    return channel
  }),
  subscribe: vi.fn(() => channel),
}
vi.mock('../../src/data/supabase', () => ({
  supabase: () => ({ channel: () => channel, removeChannel: vi.fn() }),
}))
vi.mock('../../src/data/api', () => ({ loadNight: vi.fn() }))

import { loadNight } from '../../src/data/api'
import { hostToken } from '../../src/data/hostToken'
import { useNight } from '../../src/data/useNight'

const mk = (id: string, name: string, i: number) => ({ id, group_id: 'g1', name, color_index: i })
const data = {
  night: { id: 'n1', group_id: 'g1', name: 'ערב', ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'open', created_at: '' },
  players: [mk('shalev', 'שלו', 0), mk('dani', 'דני', 1), mk('avi', 'אבי', 2), mk('yossi', 'יוסי', 3)],
  buyIns: [
    { id: 'b1', night_id: 'n1', player_id: 'shalev', agorot: 10000, created_at: '' },
    { id: 'b2', night_id: 'n1', player_id: 'dani', agorot: 10000, created_at: '' },
    { id: 'b3', night_id: 'n1', player_id: 'avi', agorot: 10000, created_at: '' },
    { id: 'b4', night_id: 'n1', player_id: 'yossi', agorot: 5000, created_at: '' },
  ],
  counts: [],
}

describe('useNight', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(loadNight).mockResolvedValue(structuredClone(data) as never)
  })

  it('computes bank from initial load', async () => {
    const { result } = renderHook(() => useNight('n1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.bankAgorot).toBe(35000)
    expect(result.current.bankChips).toBe(3500)
  })

  it('applies realtime buy-in INSERT without refetch and sets lastBuyIn', async () => {
    const { result } = renderHook(() => useNight('n1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => handlers.buy_ins({ eventType: 'INSERT', new: { id: 'b5', night_id: 'n1', player_id: 'avi', agorot: 5000, created_at: '2026-12-21T20:00:00Z' } }))
    expect(result.current.bankAgorot).toBe(40000)
    expect(result.current.lastBuyIn).toMatchObject({ playerId: 'avi', agorot: 5000 })
    expect(loadNight).toHaveBeenCalledTimes(1)
  })

  it('ignores duplicate buy-in events and merges counts and night updates', async () => {
    const { result } = renderHook(() => useNight('n1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => handlers.buy_ins({ eventType: 'INSERT', new: data.buyIns[0] }))
    expect(result.current.bankAgorot).toBe(35000)
    act(() => handlers.counts({ eventType: 'INSERT', new: { night_id: 'n1', player_id: 'avi', chips: 800 } }))
    act(() => handlers.counts({ eventType: 'UPDATE', new: { night_id: 'n1', player_id: 'avi', chips: 760 } }))
    expect(result.current.counts).toEqual([{ night_id: 'n1', player_id: 'avi', chips: 760 }])
    act(() => handlers.nights({ eventType: 'UPDATE', new: { ...data.night, status: 'closed' } }))
    expect(result.current.night?.status).toBe('closed')
  })

  it('isHost only when a token exists for the group', async () => {
    const a = renderHook(() => useNight('n1'))
    await waitFor(() => expect(a.result.current.loading).toBe(false))
    expect(a.result.current.isHost).toBe(false)
    hostToken.set('g1', 'tok')
    const b = renderHook(() => useNight('n1'))
    await waitFor(() => expect(b.result.current.loading).toBe(false))
    expect(b.result.current.isHost).toBe(true)
  })
})

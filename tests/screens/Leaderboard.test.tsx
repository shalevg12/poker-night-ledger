import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../src/data/api', () => ({ loadGroupHistory: vi.fn() }))
import { loadGroupHistory } from '../../src/data/api'
import { Leaderboard } from '../../src/screens/Leaderboard'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const night = (id: string, name: string) => ({ id, group_id: 'g', name, ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'closed', created_at: '2026-12-21T18:00:00Z' })
const bi = (n: string, p: string, a: number) => ({ id: n + p, night_id: n, player_id: p, agorot: a, created_at: '' })
const cnt = (n: string, p: string, c: number) => ({ night_id: n, player_id: p, chips: c })

function setup(players: ReturnType<typeof pl>[], buyIns: ReturnType<typeof bi>[], counts: ReturnType<typeof cnt>[]) {
  vi.mocked(loadGroupHistory).mockResolvedValue({
    group: { id: 'g', name: 'חבורה' }, players, nights: [night('n1', 'ערב א'), night('n2', 'ערב ב')], buyIns, counts,
  } as never)
  return render(
    <MemoryRouter initialEntries={['/g/g/leaderboard']}>
      <Routes>
        <Route path="/g/:groupId/leaderboard" element={<Leaderboard />} />
      </Routes>
    </MemoryRouter>,
  )
}
const four = [pl('a', 'אבי', 0), pl('b', 'בן', 1), pl('c', 'גיל', 2), pl('d', 'דני', 3)]

describe('Leaderboard', () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks() })

  it('aggregates two nights and orders the podium 2-1-3 (center = 1st in RTL)', async () => {
    const b = [bi('n1', 'a', 10000), bi('n1', 'b', 10000), bi('n1', 'c', 10000), bi('n1', 'd', 10000),
               bi('n2', 'a', 10000), bi('n2', 'b', 10000), bi('n2', 'c', 10000), bi('n2', 'd', 10000)]
    // night1: a +30 b +10 c -10 d -30 ; night2: a +10 b +10 c 0 d -20
    const c = [cnt('n1', 'a', 1300), cnt('n1', 'b', 1100), cnt('n1', 'c', 900), cnt('n1', 'd', 700),
               cnt('n2', 'a', 1100), cnt('n2', 'b', 1100), cnt('n2', 'c', 1000), cnt('n2', 'd', 800)]
    setup(four, b, c)
    await screen.findByTestId('podium')
    const places = screen.getAllByTestId('podium-place')
    expect(places.map((p) => p.getAttribute('data-place'))).toEqual(['2', '1', '3'])
    expect(places[1]).toHaveTextContent('אבי')
    expect(places[1]).toHaveTextContent('+₪40')
    expect(places[0]).toHaveTextContent('בן')
  })

  it('shows only existing places with fewer than 3 players', async () => {
    const b = [bi('n1', 'a', 10000), bi('n1', 'b', 10000)]
    const c = [cnt('n1', 'a', 1200), cnt('n1', 'b', 800)]
    setup([pl('a', 'אבי', 0), pl('b', 'בן', 1)], b, c)
    await screen.findByTestId('podium')
    expect(screen.getAllByTestId('podium-place').map((p) => p.getAttribute('data-place'))).toEqual(['2', '1'])
  })

  it('lists closed nights on the nights tab', async () => {
    setup(four, [bi('n1', 'a', 10000)], [cnt('n1', 'a', 1000)])
    await screen.findByTestId('podium')
    fireEvent.click(screen.getByRole('button', { name: 'ערבים' }))
    expect(screen.getByRole('link', { name: /ערב א/ })).toHaveAttribute('href', '/n/n1/settle')
  })

  it('shows + ערב חדש only for the host', async () => {
    setup(four, [], [])
    await screen.findByTestId('podium')
    expect(screen.queryByRole('button', { name: /ערב חדש/ })).toBeNull()
  })

  it('a guest can reach the recovery code form; the admin does not need it', async () => {
    const { unmount } = setup(four, [], [])
    expect(await screen.findByRole('link', { name: /קוד שחזור/ })).toHaveAttribute('href', '/g/g/new')
    unmount()
    localStorage.setItem('pnl:host:g', 'tok')
    setup(four, [], [])
    await screen.findByTestId('podium')
    expect(screen.queryByRole('link', { name: /קוד שחזור/ })).toBeNull()
  })
})

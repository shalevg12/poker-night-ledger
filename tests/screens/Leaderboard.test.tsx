import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom'

vi.mock('../../src/data/api', () => ({ loadGroupHistory: vi.fn(), claimHost: vi.fn(), createGroup: vi.fn(), createNight: vi.fn(), loadActiveNights: vi.fn().mockResolvedValue([]) }))
import { claimHost, createNight, loadActiveNights, loadGroupHistory } from '../../src/data/api'
import { hostToken, myGroups } from '../../src/data/hostToken'
import { Leaderboard } from '../../src/screens/Leaderboard'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const night = (id: string, name: string) => ({ id, group_id: 'g', name, ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'closed', created_at: '2026-12-21T18:00:00Z' })
const bi = (n: string, p: string, a: number) => ({ id: n + p, night_id: n, player_id: p, agorot: a, created_at: '' })
const cnt = (n: string, p: string, c: number) => ({ night_id: n, player_id: p, chips: c })

function Night() {
  const from = (useLocation().state as { from?: string } | null)?.from
  return <div>{`night ${useParams().nightId}, from ${from ?? 'nowhere'}`}</div>
}

function setup(players: ReturnType<typeof pl>[], buyIns: ReturnType<typeof bi>[], counts: ReturnType<typeof cnt>[], state?: unknown, cashOuts: unknown[] = []) {
  vi.mocked(loadGroupHistory).mockResolvedValue({
    group: { id: 'g', name: 'חבורה' }, players, nights: [night('n1', 'ערב א'), night('n2', 'ערב ב')], buyIns, counts, cashOuts,
  } as never)
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/g/g/leaderboard', state }]}>
      <Routes>
        <Route path="/g/:groupId/leaderboard" element={<Leaderboard />} />
        <Route path="/n/:nightId" element={<Night />} />
        <Route path="/n/:nightId/settle" element={<Night />} />
      </Routes>
    </MemoryRouter>,
  )
}
const four = [pl('a', 'אבי', 0), pl('b', 'בן', 1), pl('c', 'גיל', 2), pl('d', 'דני', 3)]

describe('Leaderboard, someone left early', () => {
  it('counts the game result and ignores payments', async () => {
    setup([pl('a', 'אבא', 0), pl('b', 'בני', 1)], [bi('n1', 'a', 10000), bi('n1', 'b', 10000)], [cnt('n1', 'b', 1700)], undefined,
      [{ id: 'c', night_id: 'n1', player_id: 'a', chips: 300, pay_from: 'a', pay_to: 'b', pay_agorot: 7000, created_at: '' }])
    const podium = await screen.findByTestId('podium')
    expect(podium).toHaveTextContent('+₪70')
    expect(podium).toHaveTextContent('−₪70')
  })
})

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

  it('shows the active tables, and no night that ended empty', async () => {
    vi.mocked(loadActiveNights).mockResolvedValueOnce([{ ...night('n5', 'אול אין'), status: 'open', created_at: new Date().toISOString() }] as never)
    setup(four, [bi('n1', 'a', 10000)], [cnt('n1', 'a', 1000)])
    expect(await screen.findByRole('button', { name: /אול אין/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ערבים' }))
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('an ended night knows the table to go back to', async () => {
    setup(four, [bi('n1', 'a', 10000)], [cnt('n1', 'a', 1000)], { from: 'now' })
    await screen.findByTestId('podium')
    fireEvent.click(screen.getByRole('button', { name: 'ערבים' }))
    fireEvent.click(screen.getByRole('link', { name: /ערב א/ }))
    expect(screen.getByText('night n1, from now')).toBeInTheDocument()
  })

  it('+ ערב חדש opens an empty default table in this group', async () => {
    hostToken.set('g', 'tok')
    vi.mocked(createNight).mockResolvedValue('n9')
    setup(four, [], [])
    fireEvent.click(await screen.findByRole('button', { name: /ערב חדש/ }))
    expect(await screen.findByText(/^night n9/)).toBeInTheDocument()
    expect(createNight).toHaveBeenCalledExactlyOnceWith({ groupId: 'g', name: expect.any(String), ratio: 10, defaultBuyinAgorot: 5000, endsAt: null, playerIds: [] })
  })

  it('says so when the new table could not be opened, and can be tried again', async () => {
    hostToken.set('g', 'tok')
    vi.mocked(createNight).mockRejectedValue(new Error('Failed to fetch'))
    setup(four, [], [])
    fireEvent.click(await screen.findByRole('button', { name: /ערב חדש/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור')
    expect(screen.getByRole('button', { name: /ערב חדש/ })).toBeEnabled()
  })

  describe('recovery code', () => {
    const openForm = async () => fireEvent.click(await screen.findByRole('button', { name: /קוד שחזור/ }))
    const submit = (code: string) => {
      fireEvent.change(screen.getByLabelText('קוד שחזור'), { target: { value: code } })
      fireEvent.click(screen.getByRole('button', { name: 'שחזור הניהול' }))
    }

    it('is offered to a guest, who gets no + ערב חדש; the admin does not need it', async () => {
      const { unmount } = setup(four, [], [])
      expect(await screen.findByRole('button', { name: /קוד שחזור/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /ערב חדש/ })).toBeNull()
      unmount()
      hostToken.set('g', 'tok')
      setup(four, [], [])
      await screen.findByTestId('podium')
      expect(screen.queryByRole('button', { name: /קוד שחזור/ })).toBeNull()
    })

    it('the right code makes this phone the manager, also for tables opened later', async () => {
      vi.mocked(claimHost).mockImplementation(async (g) => { hostToken.set(g, 'tok') })
      setup(four, [], [])
      await openForm()
      submit('493817')
      expect(await screen.findByRole('button', { name: /ערב חדש/ })).toBeInTheDocument()
      expect(claimHost).toHaveBeenCalledWith('g', '493817')
      expect(myGroups.list()).toEqual([{ id: 'g', name: 'חבורה' }])
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })

    it.each([['forbidden', 'קוד שחזור שגוי'], ['Failed to fetch', 'אין חיבור']])('%s is told apart', async (message, shown) => {
      vi.mocked(claimHost).mockRejectedValue(new Error(message))
      setup(four, [], [])
      await openForm()
      submit('111111')
      expect(await screen.findByRole('alert')).toHaveTextContent(shown)
      expect(myGroups.list()).toEqual([])
    })
  })
})

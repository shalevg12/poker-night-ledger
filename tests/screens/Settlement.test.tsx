import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../src/data/useNight', () => ({ useNight: vi.fn() }))
vi.mock('../../src/data/api', () => ({ createGroup: vi.fn(), createNight: vi.fn().mockResolvedValue('n2'), deleteNight: vi.fn(), loadActiveNights: vi.fn().mockResolvedValue([]) }))
import { createNight, deleteNight, loadActiveNights } from '../../src/data/api'
import { adminToken, hostToken } from '../../src/data/hostToken'
import { useNight } from '../../src/data/useNight'
import { Settlement } from '../../src/screens/Settlement'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const bi = (id: string, p: string, a: number) => ({ id, night_id: 'n1', player_id: p, agorot: a, created_at: '' })
const cnt = (p: string, c: number) => ({ night_id: 'n1', player_id: p, chips: c })
const base = {
  night: { id: 'n1', group_id: 'g', name: 'ערב חמישי', ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'closed', created_at: '2026-12-21T18:00:00Z' },
  players: [pl('shalev', 'שלו', 0), pl('dani', 'דני', 1), pl('avi', 'אבי', 2), pl('yossi', 'יוסי', 3)],
  buyIns: [bi('1', 'shalev', 10000), bi('2', 'dani', 10000), bi('3', 'avi', 10000), bi('4', 'yossi', 5000)],
  seats: [], cashOuts: [],
  counts: [cnt('shalev', 1300), cnt('yossi', 900), cnt('avi', 800), cnt('dani', 500)],
  isHost: false, loading: false, error: null,
}
function setup(over: Record<string, unknown> = {}) {
  vi.mocked(useNight).mockReturnValue({ ...base, ...over } as never)
  return render(
    <MemoryRouter initialEntries={['/n/n1/settle']}>
      <Routes>
        <Route path="/n/:nightId/settle" element={<Settlement />} />
        <Route path="/g/g/leaderboard" element={<div>leaderboard</div>} />
        <Route path="*" element={<div>other</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Settlement', () => {
  beforeEach(() => localStorage.clear())

  it('shows winner and exactly 3 transfers', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'המקום הראשון: יוסי' })).toBeInTheDocument()
    expect(screen.getAllByText('+₪40').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('transfer')).toHaveLength(3)
  })
  it('whatsapp link carries the encoded share text', () => {
    setup()
    const href = screen.getByRole('link', { name: /שיתוף בוואטסאפ/ }).getAttribute('href')!
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(href.split('text=')[1])).toContain('דני ← יוסי ₪40')
  })
  it('shows both names on a tie for first', () => {
    setup({
      buyIns: [bi('1', 'shalev', 10000), bi('2', 'dani', 10000), bi('3', 'avi', 10000), bi('4', 'yossi', 10000)],
      counts: [cnt('shalev', 1300), cnt('yossi', 1300), cnt('avi', 700), cnt('dani', 700)],
    })
    expect(screen.getByRole('heading', { name: 'המקום הראשון: יוסי ושלו' })).toBeInTheDocument()
  })
  it('has no edit controls for viewers', () => {
    setup()
    expect(screen.queryByRole('button', { name: /כניסה|ספירה/ })).toBeNull()
  })
  it('says so when everyone is even', () => {
    setup({ counts: [cnt('shalev', 1000), cnt('dani', 1000), cnt('avi', 1000), cnt('yossi', 500)] })
    expect(screen.getByText('ערב מאוזן')).toBeInTheDocument()
    expect(screen.queryByTestId('transfer')).toBeNull()
  })
  it('opens the next table in the same group', async () => {
    hostToken.set('g', 'tok')
    setup({ isHost: true })
    fireEvent.click(screen.getByRole('button', { name: 'שולחן חדש' }))
    expect(await screen.findByText('other')).toBeInTheDocument()
    expect(createNight).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g' }))
  })
  it.each([['a winner', {}], ['everyone even', { counts: [cnt('shalev', 1000), cnt('dani', 1000), cnt('avi', 1000), cnt('yossi', 500)] }]])('leads to the leaderboard with %s', (_, over) => {
    setup(over)
    fireEvent.click(screen.getByRole('button', { name: 'טבלת הדירוג' }))
    expect(screen.getByText('leaderboard')).toBeInTheDocument()
  })
  it.each([['a winner', {}], ['everyone even', { counts: [cnt('shalev', 1000), cnt('dani', 1000), cnt('avi', 1000), cnt('yossi', 500)] }]])('shows the active tables with %s', async (_, over) => {
    vi.mocked(loadActiveNights).mockResolvedValueOnce([{ ...base.night, id: 'n5', name: 'אול אין', status: 'open', created_at: new Date().toISOString() }] as never)
    setup(over)
    expect(await screen.findByRole('button', { name: /אול אין/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ערב חמישי/ })).toBeNull()
  })
  it('only the system admin can delete it, after confirming', async () => {
    const { unmount } = setup({ isHost: true })
    expect(screen.queryByRole('button', { name: 'מחיקת השולחן' })).toBeNull()
    unmount()
    adminToken.set('ADMIN')
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'מחיקת השולחן' }))
    expect(deleteNight).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }))
    expect(await screen.findByText('leaderboard')).toBeInTheDocument()
    expect(deleteNight).toHaveBeenCalledExactlyOnceWith('n1')
    adminToken.clear()
  })
  it('says so when nobody played', () => {
    setup({ players: [], buyIns: [], counts: [] })
    expect(screen.getByText('אף אחד לא שיחק בו')).toBeInTheDocument()
  })
})

describe('Settlement, someone left early', () => {
  const left = (chips: number, pay: [string, string, number] | null) => ({ id: 'c', night_id: 'n1', player_id: 'dani', chips, pay_from: pay?.[0] ?? null, pay_to: pay?.[1] ?? null, pay_agorot: pay?.[2] ?? null, created_at: '' })
  const seats = [{ player_id: 'dani', seat_index: null, joined_at: '', left_at: 'x' }]
  const counts = base.counts.filter((c) => c.player_id !== 'dani')

  it('offsets what was already paid and lists it', () => {
    setup({ seats, counts, cashOuts: [left(500, ['dani', 'yossi', 4000])] })
    expect(screen.getByTestId('paid')).toHaveTextContent('₪40')
    expect(screen.getAllByTestId('transfer').map((e) => e.textContent)).toEqual([expect.stringContaining('₪10'), expect.stringContaining('₪20')])
    expect(screen.getAllByTestId('result')).toHaveLength(4)
    expect(screen.getByText(/קמו לפני הסוף/)).toHaveTextContent('דני')
    expect(decodeURIComponent(screen.getByRole('link', { name: /שיתוף/ }).getAttribute('href')!)).toContain('כבר הועבר בביט:\nדני ← יוסי ₪40')
  })
  it('an even night can still have money to give back', () => {
    setup({ seats, counts: [cnt('shalev', 1000), cnt('avi', 1000), cnt('yossi', 500)], cashOuts: [left(1000, ['dani', 'yossi', 4000])] })
    expect(screen.getByRole('heading', { name: 'ערב מאוזן' })).toBeInTheDocument()
    expect(screen.getByTestId('transfer')).toHaveTextContent('₪40')
  })
})

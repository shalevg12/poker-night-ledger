import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../src/data/useNight', () => ({ useNight: vi.fn() }))
vi.mock('../../src/data/api', () => ({ setCount: vi.fn().mockResolvedValue(undefined), setNightStatus: vi.fn().mockResolvedValue(undefined) }))
import { useNight } from '../../src/data/useNight'
import { setCount, setNightStatus } from '../../src/data/api'
import { Count } from '../../src/screens/Count'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const bi = (id: string, p: string, a: number) => ({ id, night_id: 'n1', player_id: p, agorot: a, created_at: '' })
const cnt = (p: string, c: number) => ({ night_id: 'n1', player_id: p, chips: c })
const seats = ['shalev', 'dani', 'avi', 'yossi', 'ghost'].map((player_id, seat_index) => ({ player_id, seat_index, joined_at: '' }))
const base = {
  seats, reload: vi.fn().mockResolvedValue(undefined), offline: false,
  night: { id: 'n1', group_id: 'g', name: 'ערב', ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'counting', created_at: '' },
  players: [pl('shalev', 'שלו', 0), pl('dani', 'דני', 1), pl('avi', 'אבי', 2), pl('yossi', 'יוסי', 3), pl('ghost', 'רוח', 4)],
  buyIns: [bi('1', 'shalev', 10000), bi('2', 'dani', 10000), bi('3', 'avi', 10000), bi('4', 'yossi', 5000)],
  cashOuts: [],
  counts: [cnt('shalev', 1300), cnt('yossi', 900), cnt('dani', 500), cnt('avi', 760)],
  isHost: true, bankAgorot: 35000, bankChips: 3500, loading: false, error: null,
}

function setup(over: Record<string, unknown> = {}) {
  vi.mocked(useNight).mockReturnValue({ ...base, ...over } as never)
  return render(
    <MemoryRouter initialEntries={['/n/n1/count']}>
      <Routes>
        <Route path="/n/:nightId/count" element={<Count />} />
        <Route path="/n/:nightId/settle" element={<div>settle</div>} />
        <Route path="/n/:nightId" element={<div>table</div>} />
      </Routes>
    </MemoryRouter>,
  )
}
const field = (name: string) => screen.getByLabelText(`ז׳יטונים של ${name}`)

describe('Count', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks() })
  afterEach(() => vi.useRealTimers())

  it('shows the −40 message and disabled CTA for Figma values', () => {
    setup()
    expect(screen.getByText('חסרים 40 ז׳יטונים. ספרו שוב לפני שסוגרים')).toBeInTheDocument()
    expect(screen.getByTestId('counted')).toHaveTextContent('3,460')
    expect(screen.getByText('מתוך 3,500')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'סגירת הערב' })).toBeDisabled()
  })
  it('does not list a player who never bought in and has no chips', () => {
    setup()
    expect(screen.queryByLabelText('ז׳יטונים של רוח')).toBeNull()
  })
  it('enables CTA when avi is 800', () => {
    setup()
    fireEvent.change(field('אבי'), { target: { value: '800' } })
    expect(screen.getByText('מאוזן. כל הז׳יטונים נספרו')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'סגירת הערב' })).toBeEnabled()
  })
  it('ignores letters', () => {
    setup()
    fireEvent.change(field('אבי'), { target: { value: '8a0b' } })
    expect((field('אבי') as HTMLInputElement).value).toBe('80')
  })
  it('debounces setCount by 400ms', () => {
    setup()
    fireEvent.change(field('אבי'), { target: { value: '800' } })
    expect(setCount).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(400) })
    expect(setCount).toHaveBeenCalledWith('n1', 'avi', 800)
  })
  it('closing calls setNightStatus closed', async () => {
    setup()
    fireEvent.change(field('אבי'), { target: { value: '800' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'סגירת הערב' })) })
    expect(setNightStatus).toHaveBeenCalledWith('n1', 'closed')
  })
  it('names the one player left to count', () => {
    setup({ counts: base.counts.filter((c) => c.player_id !== 'avi') })
    expect(screen.getByText('נשאר לספור את אבי. חסרים 800 ז׳יטונים')).toBeInTheDocument()
  })
  it('says how many are left when there are several', () => {
    setup({ counts: [cnt('shalev', 1300)] })
    expect(screen.getByText('נשארו 3 שחקנים לספור. חסרים 2,200 ז׳יטונים')).toBeInTheDocument()
  })
  it('keeps seat order and puts players without a seat last', () => {
    setup({ seats: [{ player_id: 'yossi', seat_index: null, joined_at: '' }, ...[...seats].reverse().filter((x) => x.player_id !== 'yossi')] })
    expect(screen.getAllByRole('textbox').map((e) => e.getAttribute('aria-label'))).toEqual(['שלו', 'דני', 'אבי', 'יוסי'].map((n) => `ז׳יטונים של ${n}`))
  })
  it('retries a number whose save failed before closing', async () => {
    setup()
    vi.mocked(setCount).mockRejectedValueOnce(new Error('Failed to fetch'))
    fireEvent.change(field('אבי'), { target: { value: '800' } })
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(screen.getByRole('alert')).toHaveTextContent('עוד לא נשמר')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'סגירת הערב' })) })
    expect(setCount).toHaveBeenCalledTimes(2)
    expect(vi.mocked(setCount).mock.invocationCallOrder[1]).toBeLessThan(vi.mocked(setNightStatus).mock.invocationCallOrder[0])
  })
  it('goes back to the game', async () => {
    setup()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'חזרה למשחק' })) })
    expect(setNightStatus).toHaveBeenCalledWith('n1', 'open')
    expect(screen.getByText('table')).toBeInTheDocument()
  })
  it('a guest only watches', () => {
    setup({ isHost: false })
    expect(screen.getByText('סופרים ז׳יטונים')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /סגירת|חזרה/ })).toBeNull()
    expect(screen.getByText('1,300')).toBeInTheDocument()
  })
  it('leaves out whoever left, and says how much went with them', () => {
    setup({
      seats: base.seats.map((x) => (x.player_id === 'avi' ? { ...x, seat_index: null, left_at: 'x' } : x)),
      cashOuts: [{ id: 'c', night_id: 'n1', player_id: 'avi', chips: 800, pay_from: null, pay_to: null, pay_agorot: null, created_at: '' }],
      counts: base.counts.filter((c) => c.player_id !== 'avi'), bankChips: 2700, bankAgorot: 27000,
    })
    expect(screen.queryByLabelText('ז׳יטונים של אבי')).toBeNull()
    expect(screen.getByText(/עוד 800 ז׳יטונים יצאו עם/)).toHaveTextContent('אבי')
    expect(screen.getByRole('button', { name: 'סגירת הערב' })).toBeEnabled()
  })
})

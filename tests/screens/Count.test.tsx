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
const base = {
  night: { id: 'n1', group_id: 'g', name: 'ערב', ratio: 10, default_buyin_agorot: 5000, ends_at: null, status: 'counting', created_at: '' },
  players: [pl('shalev', 'שלו', 0), pl('dani', 'דני', 1), pl('avi', 'אבי', 2), pl('yossi', 'יוסי', 3), pl('ghost', 'רוח', 4)],
  buyIns: [bi('1', 'shalev', 10000), bi('2', 'dani', 10000), bi('3', 'avi', 10000), bi('4', 'yossi', 5000)],
  counts: [cnt('shalev', 1300), cnt('yossi', 900), cnt('dani', 500), cnt('avi', 760)],
  isHost: true, bankAgorot: 35000, bankChips: 3500, loading: false, error: null,
}

function setup() {
  vi.mocked(useNight).mockReturnValue(base as never)
  return render(
    <MemoryRouter initialEntries={['/n/n1/count']}>
      <Routes>
        <Route path="/n/:nightId/count" element={<Count />} />
        <Route path="/n/:nightId/settle" element={<div>settle</div>} />
      </Routes>
    </MemoryRouter>,
  )
}
const field = (name: string) => screen.getByLabelText(`זיטונים של ${name}`)

describe('Count', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks() })
  afterEach(() => vi.useRealTimers())

  it('shows the −40 message and disabled CTA for Figma values', () => {
    setup()
    expect(screen.getByText('חסרים 40 זיטונים — ספרו שוב לפני שסוגרים')).toBeInTheDocument()
    expect(screen.getByText('3,460 / 3,500')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'סיים ספירה' })).toHaveAttribute('aria-disabled', 'true')
  })
  it('does not list a player who never bought in and has no chips', () => {
    setup()
    expect(screen.queryByLabelText('זיטונים של רוח')).toBeNull()
  })
  it('enables CTA when avi is 800', () => {
    setup()
    fireEvent.change(field('אבי'), { target: { value: '800' } })
    expect(screen.getByText('מאוזן ✓')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'סיים ספירה' })).not.toHaveAttribute('aria-disabled', 'true')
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
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'סיים ספירה' })) })
    expect(setNightStatus).toHaveBeenCalledWith('n1', 'closed')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../src/data/useNight', () => ({ useNight: vi.fn() }))
vi.mock('../../src/data/api', () => ({ addBuyIn: vi.fn().mockResolvedValue(undefined), setNightStatus: vi.fn().mockResolvedValue(undefined) }))
import { useNight } from '../../src/data/useNight'
import { addBuyIn } from '../../src/data/api'
import { LiveTable } from '../../src/screens/LiveTable'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const base = {
  night: { id: 'n1', group_id: 'g', name: 'ערב חמישי', ratio: 10, default_buyin_agorot: 5000, ends_at: new Date(Date.now() + 72 * 60000).toISOString(), status: 'open', created_at: '' },
  players: [pl('shalev', 'שלו', 0), pl('dani', 'דני', 1), pl('avi', 'אבי', 2), pl('yossi', 'יוסי', 3)],
  buyIns: [
    { id: '1', night_id: 'n1', player_id: 'shalev', agorot: 10000, created_at: '' },
    { id: '2', night_id: 'n1', player_id: 'dani', agorot: 10000, created_at: '' },
    { id: '3', night_id: 'n1', player_id: 'avi', agorot: 10000, created_at: '' },
    { id: '4', night_id: 'n1', player_id: 'yossi', agorot: 5000, created_at: '' },
  ],
  counts: [], isHost: true, bankAgorot: 35000, bankChips: 3500, lastBuyIn: undefined, loading: false, error: null,
}

function setup(over: Record<string, unknown> = {}) {
  vi.mocked(useNight).mockReturnValue({ ...base, ...over } as never)
  return render(
    <MemoryRouter initialEntries={['/n/n1']}>
      <Routes>
        <Route path="/n/:nightId" element={<LiveTable />} />
        <Route path="/n/:nightId/count" element={<div>count</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LiveTable', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders seats with chip amounts', () => {
    setup()
    expect(screen.getAllByTestId('seat-amount').map((e) => e.textContent)).toEqual(['1,000', '1,000', '1,000', '500'])
  })
  it('shows the pot', () => {
    setup()
    expect(screen.getByText(/350 ₪/)).toBeInTheDocument()
    expect(screen.getByText(/3,500 זיטונים בקופה/)).toBeInTheDocument()
  })
  it('host sees + כניסה, viewer does not', () => {
    setup()
    expect(screen.getByRole('button', { name: /\+ כניסה/ })).toBeInTheDocument()
    setup({ isHost: false })
    expect(screen.getAllByRole('button', { name: /\+ כניסה/ })).toHaveLength(1)
  })
  it('confirming the sheet adds a default buy-in', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /\+ כניסה/ }))
    fireEvent.click(screen.getByRole('button', { name: 'אשר' }))
    await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('n1', 'shalev', 5000))
  })
  it('reads הזמן נגמר after ends_at', () => {
    setup({ night: { ...base.night, ends_at: new Date(Date.now() - 60000).toISOString() } })
    expect(screen.getByText('הזמן נגמר')).toBeInTheDocument()
  })
})

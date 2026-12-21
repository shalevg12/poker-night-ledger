import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../src/data/api', () => ({
  loadGroup: vi.fn(),
  createNight: vi.fn(),
  addPlayer: vi.fn(),
  claimHost: vi.fn(),
}))
import { loadGroup, createNight } from '../../src/data/api'
import { NewNight } from '../../src/screens/NewNight'

const players = [
  { id: 'shalev', group_id: 'g', name: 'שלו', color_index: 0 },
  { id: 'dani', group_id: 'g', name: 'דני', color_index: 1 },
  { id: 'avi', group_id: 'g', name: 'אבי', color_index: 2 },
  { id: 'yossi', group_id: 'g', name: 'יוסי', color_index: 3 },
]

function setup() {
  return render(
    <MemoryRouter initialEntries={['/g/g/new']}>
      <Routes>
        <Route path="/g/:groupId/new" element={<NewNight />} />
        <Route path="/n/:nightId" element={<div>live</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('NewNight', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('pnl:host:g', 'tok')
    vi.mocked(loadGroup).mockResolvedValue({ group: { id: 'g', name: 'חבורה' }, players, nights: [] } as never)
    vi.mocked(createNight).mockResolvedValue('n1')
    Object.assign(navigator, { share: undefined, clipboard: { writeText: vi.fn() } })
  })

  it('defaults to ratio 10 with the example line', async () => {
    setup()
    expect(await screen.findByText('1 ₪ = 10 זיטונים')).toBeInTheDocument()
  })

  it('disables CTA with fewer than 2 players selected', async () => {
    setup()
    await screen.findByText('שלו')
    const cta = screen.getByRole('button', { name: /פתח ערב/ })
    expect(cta).not.toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByText('דני'))
    fireEvent.click(screen.getByText('אבי'))
    fireEvent.click(screen.getByText('יוסי'))
    expect(cta).toHaveAttribute('aria-disabled', 'true')
  })

  it('submits ratio, default buy-in in agorot and selected ids', async () => {
    setup()
    await screen.findByText('שלו')
    fireEvent.click(screen.getByText('יוסי'))
    fireEvent.click(screen.getByRole('button', { name: /פתח ערב/ }))
    await waitFor(() => expect(createNight).toHaveBeenCalled())
    const arg = vi.mocked(createNight).mock.calls[0][0]
    expect(arg).toMatchObject({ groupId: 'g', ratio: 10, defaultBuyinAgorot: 5000 })
    expect([...arg.playerIds].sort()).toEqual(['avi', 'dani', 'shalev'])
  })
})

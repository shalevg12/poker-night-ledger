import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'

vi.mock('../../src/data/api', () => ({ loadActiveNights: vi.fn(), createGroup: vi.fn(), createNight: vi.fn() }))
import { createGroup, createNight, loadActiveNights } from '../../src/data/api'
import { forgetActiveTables } from '../../src/data/activeTables'
import { hostToken, myGroups } from '../../src/data/hostToken'
import { Home } from '../../src/screens/Home'

const night = (id: string, name: string, hoursAgo: number, status = 'open') => ({ id, group_id: `g-${id}`, name, status, created_at: new Date(Date.now() - hoursAgo * 3600_000).toISOString() })
const Night = () => <div>night {useParams().nightId}</div>
const setup = () => render(
  <MemoryRouter>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/n/:nightId" element={<Night />} />
      <Route path="/g/:groupId/leaderboard" element={<div>leaderboard</div>} />
    </Routes>
  </MemoryRouter>,
)

beforeEach(() => {
  localStorage.clear()
  forgetActiveTables()
  vi.resetAllMocks()
  vi.mocked(createGroup).mockImplementation(async () => { hostToken.set('g', 'tok'); return { groupId: 'g', recoveryCode: '123456' } })
  vi.mocked(createNight).mockResolvedValue('new')
})

describe('Home', () => {
  it("lists everyone's active tables on a phone that knows none, and opens nothing by itself", async () => {
    vi.mocked(loadActiveNights).mockResolvedValue([night('a', 'ליל האסים', 1), night('b', 'אול אין', 2, 'counting')] as never)
    setup()
    expect((await screen.findAllByRole('link')).map((l) => l.getAttribute('href'))).toEqual(['/n/a', '/n/b'])
    expect(screen.getByRole('link', { name: /אול אין/ })).toHaveTextContent('בספירה')
    expect(screen.queryByRole('button', { name: 'פתיחת שולחן' })).toBeNull()
    expect(createNight).not.toHaveBeenCalled()
  })
  it('a table from more than a day ago is not shown and does not hide the +', async () => {
    vi.mocked(loadActiveNights).mockResolvedValue([night('old', 'נשכח', 24.5)] as never)
    setup()
    expect(await screen.findByRole('button', { name: 'פתיחת שולחן' })).toBeInTheDocument()
    expect(screen.queryByText('נשכח')).toBeNull()
  })
  it('opens a table only when the + is pressed', async () => {
    vi.mocked(loadActiveNights).mockResolvedValue([])
    setup()
    const plus = await screen.findByRole('button', { name: 'פתיחת שולחן' })
    expect(createGroup).not.toHaveBeenCalled()
    fireEvent.click(plus)
    expect(await screen.findByText('night new')).toBeInTheDocument()
    expect(createNight).toHaveBeenCalledTimes(1)
  })
  it('a failed + says so and can be pressed again', async () => {
    vi.mocked(loadActiveNights).mockResolvedValue([])
    vi.mocked(createNight).mockRejectedValue(new Error('Failed to fetch'))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'פתיחת שולחן' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור')
    expect(screen.getByRole('button', { name: 'פתיחת שולחן' })).toBeEnabled()
  })
  it('keeps the way to ended nights when no table is active', async () => {
    myGroups.add({ id: 'g', name: 'x' })
    vi.mocked(loadActiveNights).mockResolvedValue([])
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'טבלת הדירוג' }))
    expect(screen.getByText('leaderboard')).toBeInTheDocument()
  })
  it.each([
    ['TypeError: Load failed', /אין חיבור/],
    ['Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY', /בלי הכתובת והמפתח של Supabase/],
    ['Invalid API key', /Invalid API key/],
  ])('says what actually failed: %s', async (message, shown) => {
    vi.mocked(loadActiveNights).mockRejectedValue(new Error(message))
    setup()
    expect(await screen.findByText(shown)).toBeInTheDocument()
    if (!message.includes('Load')) expect(screen.queryByText(/אין חיבור/)).toBeNull()
  })
})

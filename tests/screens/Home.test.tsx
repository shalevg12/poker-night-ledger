import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../src/data/tables', () => ({ startTable: vi.fn(), ownTable: vi.fn(), myTables: { list: () => [] } }))
import { startTable } from '../../src/data/tables'
import { Home } from '../../src/screens/Home'

describe('Home says what actually failed', () => {
  it.each([
    ['TypeError: Load failed', /אין חיבור/],
    ['Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY', /בלי הכתובת והמפתח של Supabase/],
    ['Invalid API key', /Invalid API key/],
  ])('%s', async (message, shown) => {
    vi.mocked(startTable).mockRejectedValue(new Error(message))
    render(<MemoryRouter><Home /></MemoryRouter>)
    expect(await screen.findByText(shown)).toBeInTheDocument()
    if (!message.includes('Load')) expect(screen.queryByText(/אין חיבור/)).toBeNull()
  })
})

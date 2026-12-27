import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../src/data/useNight', () => ({ useNight: vi.fn() }))
vi.mock('../../src/data/api', () => ({
  addBuyIn: vi.fn(), setNightStatus: vi.fn(), seatPlayer: vi.fn(), seatSelf: vi.fn(), selfBuyIn: vi.fn(), undoBuyIn: vi.fn(),
  removePlayerFromNight: vi.fn(), renamePlayer: vi.fn(), renameNight: vi.fn(), updateNightSettings: vi.fn(),
  inviteUrl: vi.fn(), loadNight: vi.fn(), loadActiveNights: vi.fn(), deleteNight: vi.fn(), leaveSelf: vi.fn(), standUpPlayer: vi.fn(), cancelLeave: vi.fn(), createGroup: vi.fn(), createNight: vi.fn(),
}))
import * as api from '../../src/data/api'
import { forgetActiveTables } from '../../src/data/activeTables'
import { adminToken, hostToken, recoveryCode } from '../../src/data/hostToken'
import { participantSeat } from '../../src/data/participantSeat'
import { myTables } from '../../src/data/tables'
import { useNight } from '../../src/data/useNight'
import { LiveTable } from '../../src/screens/LiveTable'

const pl = (id: string, name: string, i: number) => ({ id, group_id: 'g', name, color_index: i })
const bi = (id: string, player_id: string, agorot: number, created_at = '2026-12-21T19:00:00Z') => ({ id, night_id: 'n1', player_id, agorot, created_at })
const seat = (player_id: string, seat_index: number | null) => ({ player_id, seat_index, joined_at: '2026-12-21T18:30:00Z' })
const night = { id: 'n1', group_id: 'g', name: 'ליל האסים', ratio: 10, default_buyin_agorot: 5000, ends_at: null as string | null, status: 'open', created_at: new Date(Date.now() - 3600_000).toISOString() }
const reload = vi.fn()
const base = {
  night,
  players: [pl('shalev', 'שלו', 0), pl('dani', 'דני', 1), pl('avi', 'אבי', 2), pl('yossi', 'יוסי', 3)],
  seats: [seat('yossi', 4), seat('shalev', 0), seat('dani', 1), seat('avi', 3)],
  buyIns: [bi('1', 'shalev', 10000), bi('2', 'dani', 10000), bi('3', 'avi', 10000), bi('4', 'yossi', 5000), bi('5', 'yossi', 2000, '2026-12-21T20:00:00Z')],
  counts: [], cashOuts: [] as unknown[], isHost: true, bankAgorot: 37000, bankChips: 3700, lastBuyIn: undefined, loading: false, error: null, offline: false, reload,
}

const LeaderboardStub = () => <div>leaderboard from {(useLocation().state as { from?: string } | null)?.from}</div>

function setup(over: Record<string, unknown> = {}, url = '/n/n1') {
  vi.mocked(useNight).mockReturnValue({ ...base, ...over } as never)
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/" element={<div>home</div>} />
        <Route path="/n/:nightId" element={<LiveTable />} />
        <Route path="/n/:nightId/count" element={<div>count</div>} />
        <Route path="/g/g/leaderboard" element={<LeaderboardStub />} />
        <Route path="/n/:nightId/settle" element={<div>settle</div>} />
      </Routes>
    </MemoryRouter>,
  )
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const dialog = () => within(screen.getByRole('dialog'))
const plusSeats = () => screen.queryAllByRole('button', { name: /פנוי/ })

beforeEach(() => {
  localStorage.clear()
  vi.resetAllMocks()
  for (const f of Object.values(api)) vi.mocked(f as () => Promise<unknown>).mockResolvedValue(undefined)
  reload.mockResolvedValue(undefined)
  vi.mocked(api.loadActiveNights).mockResolvedValue([])
  forgetActiveTables()
  vi.mocked(api.inviteUrl).mockResolvedValue('https://app.test/n/n1?i=code')
})

describe('LiveTable, everyone', () => {
  it('renders seats clockwise with chip amounts', () => {
    setup()
    expect(screen.getAllByTestId('seat-amount').map((e) => e.textContent)).toEqual(['1,000', '1,000', '1,000', '700'])
  })
  it('shows the pot', () => {
    setup()
    expect(screen.getByTestId('bank')).toHaveTextContent('₪370')
    expect(screen.getByText(/3,700 ז׳יטונים על השולחן/)).toBeInTheDocument()
  })
  it('reads הזמן נגמר after ends_at', () => {
    setup({ night: { ...night, ends_at: new Date(Date.now() - 60000).toISOString() } })
    expect(screen.getByText('הזמן נגמר')).toBeInTheDocument()
  })
  it.each([['counting', 'count'], ['closed', 'settle']])('follows a %s night', (status, page) => {
    setup({ night: { ...night, status } })
    expect(screen.getByText(page)).toBeInTheDocument()
  })
  it('announces a buy-in', () => {
    setup({ lastBuyIn: { id: '2', playerId: 'yossi', agorot: 5000, at: '' } })
    expect(screen.getByRole('status')).toHaveTextContent('יוסי: עוד ₪50')
  })
  it('details list everyone, including a player without a seat', () => {
    setup({ players: [...base.players, pl('ron', 'רון', 9)], seats: [...base.seats, seat('ron', null)] })
    click(/פרטי השולחן/)
    expect(dialog().getAllByRole('listitem')).toHaveLength(5)
    expect(dialog().getByText('רון')).toBeInTheDocument()
    expect(dialog().getAllByRole('listitem')[3]).toHaveTextContent('₪50 + ₪20')
  })
  it('a broken link leads to the active tables and is forgotten', () => {
    myTables.put(night as never)
    setup({ night: null, error: new Error('not_found') })
    expect(screen.getByText('השולחן לא נמצא')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'לשולחנות הפעילים' })).toBeEnabled()
    expect(myTables.list()).toEqual([])
  })
})

describe('LiveTable, admin', () => {
  it('seats a player with one name', async () => {
    setup()
    expect(plusSeats()).toHaveLength(5)
    click(/כיסא 3 פנוי/)
    expect(dialog().getByRole('button', { name: /להושיב עם/ })).toBeDisabled()
    type('שם השחקן', '  רון ')
    click(/להושיב עם ₪50/)
    await waitFor(() => expect(api.seatPlayer).toHaveBeenCalledWith('n1', 2, 'רון'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
  it('a taken name is an error on the field, cleared by editing', async () => {
    vi.mocked(api.seatPlayer).mockRejectedValue(new Error('name_taken'))
    setup()
    click(/כיסא 3 פנוי/)
    type('שם השחקן', 'דני')
    click(/להושיב עם/)
    expect(await screen.findByText('כבר יש דני בשולחן. הוסיפו אות או כינוי')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /להושיב עם/ })).toBeDisabled()
    type('שם השחקן', 'דני ב')
    expect(screen.getByRole('button', { name: /להושיב עם/ })).toBeEnabled()
  })
  it('a seat taken meanwhile closes the sheet and says so', async () => {
    vi.mocked(api.seatPlayer).mockRejectedValue(new Error('seat_taken'))
    setup()
    click(/כיסא 3 פנוי/)
    type('שם השחקן', 'רון')
    click(/להושיב עם/)
    expect(await screen.findByText('הכיסא נתפס, בחרו אחר')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('re-buys once for a double tap', async () => {
    setup()
    click(/^יוסי,/)
    const b = dialog().getByRole('button', { name: /עוד ₪50/ })
    fireEvent.click(b)
    fireEvent.click(b)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.addBuyIn).toHaveBeenCalledTimes(1)
    expect(api.addBuyIn).toHaveBeenCalledWith('n1', 'yossi', 5000)
  })
  it('re-buys another whole amount', async () => {
    setup()
    click(/^יוסי,/)
    click('סכום אחר')
    type('סכום אחר בשקלים', '12.5a')
    expect(screen.getByText('שווה 1,250 ז׳יטונים')).toBeInTheDocument()
    type('סכום אחר בשקלים', '0')
    expect(screen.getByRole('button', { name: 'כניסה' })).toBeDisabled()
    type('סכום אחר בשקלים', '120')
    click('כניסה של ₪120')
    await waitFor(() => expect(api.addBuyIn).toHaveBeenCalledWith('n1', 'yossi', 12000))
  })
  it('undoes one buy-in, newest listed first', async () => {
    setup()
    click(/^יוסי,/)
    expect(dialog().getAllByRole('listitem').map((e) => e.textContent)).toEqual([expect.stringContaining('שנייה'), expect.stringContaining('ראשונה')])
    click(/ביטול כניסה שנייה/)
    await waitFor(() => expect(api.undoBuyIn).toHaveBeenCalledWith('n1', '5'))
  })
  it('asks before removing, and cancel goes back to the player', async () => {
    setup()
    click(/^יוסי,/)
    click('הסרה (טעות)')
    expect(screen.getByRole('dialog')).toHaveTextContent('2 כניסות (₪70) יימחקו, כאילו לא ישב בשולחן')
    click('ביטול')
    expect(api.removePlayerFromNight).not.toHaveBeenCalled()
    click('הסרה (טעות)')
    click('הסרה ומחיקה')
    await waitFor(() => expect(api.removePlayerFromNight).toHaveBeenCalledWith('n1', 'yossi'))
  })
  it('renames only when the name changed', async () => {
    setup()
    click(/^יוסי,/)
    click('שינוי שם')
    expect(screen.getByRole('button', { name: 'שמירה' })).toBeDisabled()
    type('שם השחקן', 'יוסי לוי')
    click('שמירה')
    await waitFor(() => expect(api.renamePlayer).toHaveBeenCalledWith('g', 'yossi', 'יוסי לוי'))
  })
  it('saves all settings together, and the name only if it changed', async () => {
    setup()
    click('הגדרות השולחן')
    click('20')
    click('אחר')
    expect(screen.getByRole('button', { name: 'שמירה' })).toBeDisabled()
    type('סכום כניסה רגיל בשקלים', '30')
    click('שמירה')
    await waitFor(() => expect(api.updateNightSettings).toHaveBeenCalledWith('n1', expect.objectContaining({ ratio: 20, defaultBuyinAgorot: 3000, endsAt: null })))
    expect(api.renameNight).not.toHaveBeenCalled()
  })
  it('shows the recovery code in the settings, or says it was not kept', () => {
    const { unmount } = setup()
    click('הגדרות השולחן')
    expect(dialog().getByText(/לא נשמר בטלפון הזה/)).toBeInTheDocument()
    unmount()
    recoveryCode.set('g', '493817')
    setup()
    click('הגדרות השולחן')
    expect(dialog().getByText('493817')).toBeInTheDocument()
  })
  it('shares the invite link and never the host token', async () => {
    hostToken.set('g', 'SECRET-HOST-TOKEN')
    setup()
    const link = await screen.findByRole('link', { name: /הזמנה בוואטסאפ/ })
    const href = decodeURIComponent(link.getAttribute('href')!)
    expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(href).toContain('https://app.test/n/n1?i=code')
    expect(href).not.toContain('SECRET-HOST-TOKEN')
  })
  it('סיום moves to the count', async () => {
    setup()
    click('סיום')
    expect(await screen.findByText('count')).toBeInTheDocument()
    expect(api.setNightStatus).toHaveBeenCalledWith('n1', 'counting')
  })
  it('offline shows the last data and turns every write off', () => {
    setup({ offline: true })
    expect(screen.getByRole('alert')).toHaveTextContent('אין חיבור')
    expect(plusSeats()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'הגדרות השולחן' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'סיום' })).toBeDisabled()
    click(/^יוסי,/)
    for (const b of dialog().getAllByRole('button').filter((x) => x.getAttribute('aria-label') !== 'סגירה')) expect(b).toBeDisabled()
    click('ניסיון נוסף')
    expect(reload).toHaveBeenCalled()
  })
  it("the scroller names everyone's active tables, whatever this phone remembers", async () => {
    myTables.put({ ...night, id: 'ended', name: 'פוקר של שישי', status: 'closed' } as never)
    vi.mocked(api.loadActiveNights).mockResolvedValue([
      night, { ...night, id: 'counted', group_id: 'x', name: 'הבלוף הגדול', status: 'counting' },
      { ...night, id: 'forgotten', name: 'נשכח', created_at: new Date(Date.now() - 25 * 3600_000).toISOString() },
    ] as never)
    setup()
    await screen.findByRole('button', { name: /הבלוף הגדול/ })
    const tokens = within(screen.getByRole('navigation', { name: 'שולחנות פעילים' })).getAllByRole('button', { name: /פרטי השולחן/ })
    expect(tokens.map((t) => t.textContent).sort()).toEqual(['הבלוף הגדול', 'ליל האסים'])
  })
  it('only the system admin can delete the table, after confirming', async () => {
    const { unmount } = setup()
    click('הגדרות השולחן')
    expect(screen.queryByRole('button', { name: 'מחיקת השולחן' })).toBeNull()
    unmount()
    adminToken.set('ADMIN')
    setup()
    click('הגדרות השולחן')
    click('מחיקת השולחן')
    expect(api.deleteNight).not.toHaveBeenCalled()
    click('מחיקה')
    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(api.deleteNight).toHaveBeenCalledExactlyOnceWith('n1')
  })
  it('closes an empty table after asking, and goes home without a settlement', async () => {
    setup({ players: [], seats: [], buyIns: [], bankAgorot: 0, bankChips: 0 })
    click('סיום')
    expect(api.setNightStatus).not.toHaveBeenCalled()
    click('סגירת השולחן')
    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(api.setNightStatus).toHaveBeenCalledExactlyOnceWith('n1', 'closed')
  })
  it('someone sitting down while it is being closed sends the admin to count', async () => {
    vi.mocked(api.setNightStatus).mockRejectedValue(new Error('unbalanced'))
    setup({ players: [], seats: [], buyIns: [], bankAgorot: 0, bankChips: 0 })
    click('סיום')
    click('סגירת השולחן')
    expect(await screen.findByRole('alert')).toHaveTextContent('צריך לספור')
    expect(reload).toHaveBeenCalled()
  })
  it('whoever watches an empty table that is closed goes home', () => {
    setup({ night: { ...night, status: 'closed' }, seats: [], isHost: false })
    expect(screen.getByText('home')).toBeInTheDocument()
  })
  it('the leaderboard is told which table to come back to', () => {
    setup()
    click('טבלת הדירוג')
    expect(screen.getByText('leaderboard from n1')).toBeInTheDocument()
  })
})

describe('LiveTable, guest', () => {
  const guest = { isHost: false }
  it('never sees the recovery code, but reaches the leaderboard', () => {
    recoveryCode.set('g', '493817')
    setup(guest)
    expect(screen.queryByRole('button', { name: 'הגדרות השולחן' })).toBeNull()
    expect(screen.queryByText('493817')).toBeNull()
    click('טבלת הדירוג')
    expect(screen.getByText(/leaderboard/)).toBeInTheDocument()
  })
  it('whoever watches can open a table of their own, and the crown moves next to the title', async () => {
    vi.mocked(api.createGroup).mockResolvedValue({ groupId: 'mine', recoveryCode: '123456' })
    vi.mocked(api.createNight).mockResolvedValue('n9')
    setup(guest)
    const nav = screen.getByRole('navigation', { name: 'שולחנות פעילים' })
    expect(within(nav).queryByRole('button', { name: 'טבלת הדירוג' })).toBeNull()
    expect(screen.getByRole('button', { name: 'טבלת הדירוג' })).toBeEnabled()
    expect(api.createNight).not.toHaveBeenCalled()
    fireEvent.click(within(nav).getByRole('button', { name: 'פתיחת שולחן חדש' }))
    await waitFor(() => expect(api.createNight).toHaveBeenCalledTimes(1))
  })
  it.each([['the admin', {}, undefined], ['a guest with an invite', { isHost: false }, 'code']])('%s keeps the crown in the scroller', (_, over, invite) => {
    if (invite) myTables.put(night as never, { invite })
    setup(over)
    const nav = screen.getByRole('navigation', { name: 'שולחנות פעילים' })
    expect(within(nav).getByRole('button', { name: 'טבלת הדירוג' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'פתיחת שולחן חדש' })).toBeNull()
  })
  it('without an invite there is nothing to press but the details', () => {
    setup(guest)
    expect(plusSeats()).toHaveLength(0)
    expect(screen.getByText('כדי להתיישב, בקשו מהמנהל קישור הזמנה')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /סיום|הגדרות|עוד/ })).toBeNull()
    expect(api.inviteUrl).not.toHaveBeenCalled()
  })
  it('sits down with the invite from the link', async () => {
    setup(guest, '/n/n1?i=code')
    expect(screen.getByText('בחרו כיסא פנוי')).toBeInTheDocument()
    click(/כיסא 7 פנוי/)
    type('השם שלך', 'רון')
    click(/להתיישב עם ₪50/)
    await waitFor(() => expect(api.seatSelf).toHaveBeenCalledWith('n1', 'code', 6, 'רון'))
  })
  it('still has the invite after reopening the app without it', () => {
    myTables.put(night as never, { invite: 'code' })
    setup(guest)
    expect(plusSeats()).toHaveLength(5)
  })
  it('a rejected invite stops offering seats', async () => {
    myTables.put(night as never, { invite: 'bad' })
    vi.mocked(api.seatSelf).mockRejectedValue(new Error('forbidden'))
    setup(guest)
    click(/כיסא 7 פנוי/)
    type('השם שלך', 'רון')
    click(/להתיישב עם/)
    expect(await screen.findByText(/הקישור לא תקף/)).toBeInTheDocument()
    expect(plusSeats()).toHaveLength(0)
  })
  it('re-buys only for their own seat', async () => {
    participantSeat.set('n1', { playerId: 'dani', token: 't' })
    setup(guest, '/n/n1?i=code')
    expect(plusSeats()).toHaveLength(0)
    click(/עוד ₪50 לדני/)
    expect(dialog().getByRole('heading')).toHaveTextContent('להוסיף כניסה של ₪50?')
    expect(screen.getByRole('dialog')).toHaveTextContent('סך הכול הכניסות שלך יהיו ₪150')
    expect(api.selfBuyIn).not.toHaveBeenCalled()
    click('כן, להוסיף')
    await waitFor(() => expect(api.selfBuyIn).toHaveBeenCalledWith('n1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    click(/^יוסי,/)
    expect(dialog().getByText('ליל האסים')).toBeInTheDocument()
    expect(api.addBuyIn).not.toHaveBeenCalled()
  })
  it('a guest the admin removed gets to choose a seat again', async () => {
    participantSeat.set('n1', { playerId: 'dani', token: 't' })
    vi.mocked(api.selfBuyIn).mockRejectedValue(new Error('forbidden'))
    setup(guest, '/n/n1?i=code')
    click(/עוד ₪50 לדני/)
    click('כן, להוסיף')
    expect(await screen.findByText('בחרו כיסא פנוי')).toBeInTheDocument()
    expect(participantSeat.get('n1')).toBeNull()
  })
  it('a full table can be watched', () => {
    const players = Array.from({ length: 9 }, (_, i) => pl(`p${i}`, `ש${i}`, i))
    setup({ ...guest, players, seats: players.map((p, i) => seat(p.id, i)), buyIns: [] }, '/n/n1?i=code')
    expect(screen.getByText('השולחן מלא')).toBeInTheDocument()
  })
})

describe('LiveTable, leaving', () => {
  const guest = { isHost: false }
  const out = (over = {}) => ({ id: 'c1', night_id: 'n1', player_id: 'dani', chips: 300, pay_from: null, pay_to: null, pay_agorot: null, created_at: '2026-12-21T20:40:00Z', ...over })
  const daniLeft = { seats: base.seats.map((x) => (x.player_id === 'dani' ? { ...x, seat_index: null, left_at: '2026-12-21T20:40:00Z' } : x)), cashOuts: [out()], bankAgorot: 34000, bankChips: 3400 }
  const asDani = (over = {}) => { participantSeat.set('n1', { playerId: 'dani', token: 't' }); setup({ ...guest, ...over }, '/n/n1?i=code') }

  it('a loss, settled at the end by default', async () => {
    asDani()
    click('לקום')
    type('כמה ז׳יטונים יש לך?', '300')
    expect(dialog().getByRole('status')).toHaveTextContent('הפסד ₪70')
    click('המשך')
    expect(screen.getByRole('button', { name: 'לא, נתחשבן בסוף הערב' })).toHaveAttribute('aria-pressed', 'true')
    click('לקום מהשולחן')
    await waitFor(() => expect(api.leaveSelf).toHaveBeenCalledWith('n1', 300, null))
    expect(await screen.findByText(/קמת מהשולחן/)).toHaveTextContent('הפסד ₪70')
  })
  it('a loss, partly paid by Bit', async () => {
    asDani()
    click('לקום')
    type('כמה ז׳יטונים יש לך?', '300')
    click('המשך')
    click('העברתי בביט ל...')
    expect(screen.getByRole('button', { name: 'לקום מהשולחן' })).toBeDisabled()
    expect(dialog().queryByRole('button', { name: 'דני' })).toBeNull()
    click('שלו')
    type('כמה? (₪)', '70.5')
    expect(screen.getByRole('button', { name: 'לקום מהשולחן' })).toBeDisabled()
    type('כמה? (₪)', '30.5')
    click('לקום מהשולחן')
    await waitFor(() => expect(api.leaveSelf).toHaveBeenCalledWith('n1', 300, { from: 'dani', to: 'shalev', amount: 3050 }))
  })
  it('the admin gets a winner up, who already received the money', async () => {
    setup()
    click(/^דני,/)
    click('להקים מהשולחן')
    type('כמה ז׳יטונים יש לשחקן?', '1800')
    expect(dialog().getByRole('status')).toHaveTextContent('רווח ₪80')
    click('המשך')
    click('השחקן קיבל בביט מ...')
    click('יוסי')
    click('להקים מהשולחן')
    await waitFor(() => expect(api.standUpPlayer).toHaveBeenCalledWith('n1', 'dani', 1800, { from: 'yossi', to: 'dani', amount: 8000 }))
    expect(api.leaveSelf).not.toHaveBeenCalled()
  })
  it('skips the payment step when even, and refuses more chips than the table has', async () => {
    asDani()
    click('לקום')
    type('כמה ז׳יטונים יש לך?', '3701')
    expect(screen.getByRole('alert')).toHaveTextContent('יש על השולחן רק 3,700 ז׳יטונים')
    expect(screen.getByRole('button', { name: 'המשך' })).toBeDisabled()
    type('כמה ז׳יטונים יש לך?', '1000')
    click('לקום מהשולחן')
    await waitFor(() => expect(api.leaveSelf).toHaveBeenCalledWith('n1', 1000, null))
  })
  it('back from the payment step keeps the chips', async () => {
    asDani()
    click('לקום')
    type('כמה ז׳יטונים יש לך?', '300')
    click('המשך')
    click('סגירה')
    expect(await screen.findByLabelText('כמה ז׳יטונים יש לך?')).toHaveValue('300')
    expect(screen.getByRole('dialog').parentElement).not.toHaveClass('closing')
  })
  it('whoever left sees their result and comes back with a new buy-in', async () => {
    asDani(daniLeft)
    expect(screen.getByText(/קמת מהשולחן/)).toHaveTextContent('הפסד ₪70')
    expect(screen.queryByRole('button', { name: 'לקום' })).toBeNull()
    click(/כיסא 7 פנוי/)
    click('כניסה חדשה של ₪50')
    await waitFor(() => expect(api.seatSelf).toHaveBeenCalledWith('n1', 'code', 6, 'דני'))
  })
  it('details list who left, and only the admin can cancel it', async () => {
    setup({ ...daniLeft, cashOuts: [out({ pay_from: 'dani', pay_to: 'shalev', pay_agorot: 4000 })] })
    click(/פרטי השולחן/)
    const row = within(dialog().getByRole('list', { name: 'קמו מהשולחן' })).getByRole('listitem')
    expect(row).toHaveTextContent('הפסד ₪70')
    expect(row).toHaveTextContent('שולם בביט לשלו: ₪40')
    expect(within(dialog().getByRole('list', { name: 'משתתפים' })).getAllByRole('listitem')).toHaveLength(3)
    click('ביטול הקימה של דני')
    click('ביטול הקימה')
    await waitFor(() => expect(api.cancelLeave).toHaveBeenCalledWith('n1', 'c1'))
  })
  it('a guest sees who left without a cancel button', () => {
    setup({ ...guest, ...daniLeft })
    click(/פרטי השולחן/)
    expect(dialog().getByText('קמו מהשולחן')).toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: /ביטול/ })).toBeNull()
  })
  it('no removing whoever received a payment, and no new ratio', () => {
    setup({ ...daniLeft, cashOuts: [out({ pay_from: 'dani', pay_to: 'shalev', pay_agorot: 4000 })] })
    click(/^שלו,/)
    expect(dialog().queryByRole('button', { name: /הסרה/ })).toBeNull()
    expect(dialog().getByRole('button', { name: 'להקים מהשולחן' })).toBeEnabled()
  })
  it('locks the ratio once someone left', () => {
    setup(daniLeft)
    click('הגדרות השולחן')
    expect(dialog().queryByRole('button', { name: '20' })).toBeNull()
    expect(dialog().getByText('אי אפשר לשנות אחרי שמישהו קם מהשולחן')).toBeInTheDocument()
  })
})

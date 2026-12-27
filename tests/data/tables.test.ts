import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../src/data/api', () => ({ createGroup: vi.fn(), createNight: vi.fn(), loadGroup: vi.fn() }))
import { createGroup, createNight, loadGroup } from '../../src/data/api'
import { hostToken, myGroups } from '../../src/data/hostToken'
import { FUN_NAMES, funName, myTables, newTable, ownTable, startTable } from '../../src/data/tables'

const night = (id: string, day: number, status = 'open', group_id = 'g') => ({ id, group_id, name: id, status, created_at: `2026-12-${day}T18:00:00Z` }) as never

describe('tables', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetAllMocks()
    vi.mocked(createGroup).mockImplementation(async () => { hostToken.set('g1', 'tok'); return { groupId: 'g1', recoveryCode: '123456' } })
    vi.mocked(createNight).mockResolvedValue('n1')
    vi.mocked(loadGroup).mockResolvedValue({ group: { id: 'g1', name: '' }, players: [], nights: [] })
  })

  it('opens one default table on a new phone, even when asked twice at once', async () => {
    expect(await Promise.all([startTable(), startTable()])).toEqual(['n1', 'n1'])
    expect(createGroup).toHaveBeenCalledTimes(1)
    expect(createGroup).toHaveBeenCalledWith(expect.any(String), [])
    expect(createNight).toHaveBeenCalledTimes(1)
    expect(createNight).toHaveBeenCalledWith({ groupId: 'g1', name: expect.any(String), ratio: 10, defaultBuyinAgorot: 5000, endsAt: null, playerIds: [] })
    expect(FUN_NAMES).toContain(vi.mocked(createNight).mock.calls[0][0].name)
  })

  it('a retry after a failed create reuses the group', async () => {
    vi.mocked(createNight).mockRejectedValueOnce(new Error('Failed to fetch'))
    await expect(startTable()).rejects.toThrow()
    expect(await startTable()).toBe('n1')
    expect(createGroup).toHaveBeenCalledTimes(1)
  })

  it('opens the last used table that is not closed', async () => {
    myTables.put(night('old', 10), { openedAt: 5 })
    myTables.put(night('closed', 12, 'closed'), { openedAt: 9 })
    myTables.put(night('other', 11), { openedAt: 1 })
    expect(await startTable()).toBe('old')
    expect(createNight).not.toHaveBeenCalled()
  })

  it('brings in the nights of a phone that only remembers a group', async () => {
    myGroups.add({ id: 'g', name: 'חבורה' })
    vi.mocked(loadGroup).mockResolvedValue({ group: { id: 'g', name: 'חבורה' }, players: [], nights: [night('b', 20, 'closed'), night('a', 10, 'closed')] } as never)
    expect(await startTable()).toBe('b')
    expect(myTables.list().map((t) => t.id)).toEqual(['b', 'a'])
  })

  it('lists newest first and keeps the invite when a table is refreshed', () => {
    myTables.put(night('a', 10), { invite: 'code' })
    myTables.put(night('b', 12))
    myTables.put(night('a', 10, 'closed'))
    expect(myTables.list().map((t) => t.id)).toEqual(['b', 'a'])
    expect(myTables.get('a')).toMatchObject({ status: 'closed', invite: 'code' })
  })

  it('a new table joins the group this phone manages', async () => {
    hostToken.set('mine', 'tok')
    myGroups.add({ id: 'mine', name: 'x' })
    await newTable('someone-elses')
    expect(createGroup).not.toHaveBeenCalled()
    expect(createNight).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'mine' }))
  })

  it("a guest's own table is the open one they manage, not one they joined", async () => {
    hostToken.set('mine', 'tok')
    myTables.put(night('joined', 20, 'open', 'other'))
    myTables.put(night('hosted', 10, 'open', 'mine'))
    expect(await ownTable()).toBe('hosted')
  })

  it('does not repeat a name while others are free', () => {
    expect(funName(FUN_NAMES.slice(1), () => 0.99)).toBe(FUN_NAMES[0])
  })
})

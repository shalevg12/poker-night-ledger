import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../src/data/api', () => ({ createGroup: vi.fn(), createNight: vi.fn() }))
import { createGroup, createNight } from '../../src/data/api'
import { hostToken, myGroups } from '../../src/data/hostToken'
import { FUN_NAMES, funName, lastGroup, myTables, newTable } from '../../src/data/tables'

const night = (id: string, day: number, status = 'open', group_id = 'g') => ({ id, group_id, name: id, status, created_at: `2026-12-${day}T18:00:00Z` }) as never

describe('tables', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetAllMocks()
    vi.mocked(createGroup).mockImplementation(async () => { hostToken.set('g1', 'tok'); return { groupId: 'g1', recoveryCode: '123456' } })
    vi.mocked(createNight).mockResolvedValue('n1')
  })

  it('opens one default table for a double tap', async () => {
    expect(await Promise.all([newTable(), newTable()])).toEqual(['n1', 'n1'])
    expect(createGroup).toHaveBeenCalledTimes(1)
    expect(createGroup).toHaveBeenCalledWith(expect.any(String), [])
    expect(createNight).toHaveBeenCalledTimes(1)
    expect(createNight).toHaveBeenCalledWith({ groupId: 'g1', name: expect.any(String), ratio: 10, defaultBuyinAgorot: 5000, endsAt: null, playerIds: [] })
    expect(FUN_NAMES).toContain(vi.mocked(createNight).mock.calls[0][0].name)
  })

  it('a retry after a failed create reuses the group', async () => {
    vi.mocked(createNight).mockRejectedValueOnce(new Error('Failed to fetch'))
    await expect(newTable()).rejects.toThrow()
    expect(await newTable()).toBe('n1')
    expect(createGroup).toHaveBeenCalledTimes(1)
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

  it("the leaderboard to offer is that of the last table visited, else of a remembered group", () => {
    expect(lastGroup()).toBeUndefined()
    myGroups.add({ id: 'mine', name: 'x' })
    expect(lastGroup()).toBe('mine')
    myTables.put(night('a', 10, 'closed', 'ga'), { openedAt: 5 })
    myTables.put(night('b', 12, 'open', 'gb'), { openedAt: 1 })
    expect(lastGroup()).toBe('ga')
  })

  it('does not repeat a name while others are free', () => {
    expect(funName(FUN_NAMES.slice(1), () => 0.99)).toBe(FUN_NAMES[0])
  })
})

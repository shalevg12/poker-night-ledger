import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
vi.mock('../../src/data/supabase', () => ({
  supabase: () => ({
    rpc,
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { group_id: 'g1' }, error: null }) }) }) }),
  }),
}))

import {
  claimAdmin, deleteNight, inviteUrl, removePlayerFromNight, renameNight, renamePlayer, seatPlayer, seatSelf, selfBuyIn, undoBuyIn, updateNightSettings,
} from '../../src/data/api'
import { adminToken, hostToken } from '../../src/data/hostToken'
import { participantSeat } from '../../src/data/participantSeat'

const ok = (data: unknown = null) => rpc.mockResolvedValueOnce({ data, error: null })

describe('table-first api', () => {
  beforeEach(() => {
    localStorage.clear()
    rpc.mockReset()
  })

  it('admin calls send the host token of the night’s group', async () => {
    hostToken.set('g1', 'HOST')
    ok('p1')
    expect(await seatPlayer('n1', 3, 'דני')).toBe('p1')
    expect(rpc).toHaveBeenLastCalledWith('seat_player', { p_host_token: 'HOST', p_night_id: 'n1', p_seat_index: 3, p_name: 'דני' })
    ok()
    await renameNight('n1', 'ליל האסים')
    expect(rpc).toHaveBeenLastCalledWith('rename_night', { p_host_token: 'HOST', p_night_id: 'n1', p_name: 'ליל האסים' })
    ok()
    await updateNightSettings('n1', { ratio: 10, defaultBuyinAgorot: 5000, endsAt: null })
    expect(rpc).toHaveBeenLastCalledWith('update_night_settings', {
      p_host_token: 'HOST', p_night_id: 'n1', p_ratio: 10, p_default_buyin_agorot: 5000, p_ends_at: null,
    })
    ok()
    await removePlayerFromNight('n1', 'p1')
    expect(rpc).toHaveBeenLastCalledWith('remove_player_from_night', { p_host_token: 'HOST', p_night_id: 'n1', p_player_id: 'p1' })
    ok()
    await renamePlayer('g1', 'p1', 'דניאל')
    expect(rpc).toHaveBeenLastCalledWith('rename_player', { p_host_token: 'HOST', p_player_id: 'p1', p_name: 'דניאל' })
    ok()
    await undoBuyIn('n1', 'b1')
    expect(rpc).toHaveBeenLastCalledWith('undo_buy_in', { p_host_token: 'HOST', p_buy_in_id: 'b1' })
  })

  it('admin calls are refused on a phone without the host token', async () => {
    await expect(seatPlayer('n1', 0, 'דני')).rejects.toThrow('forbidden')
    await expect(inviteUrl('n1')).rejects.toThrow('forbidden')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('the admin code opens every group, and its token never replaces the host token', async () => {
    ok(null)
    await expect(claimAdmin('000000')).rejects.toThrow('forbidden')
    expect(adminToken.get()).toBeNull()
    await expect(deleteNight('n1')).rejects.toThrow('forbidden')
    ok('ADMIN')
    await claimAdmin('123456')
    expect(rpc).toHaveBeenLastCalledWith('claim_admin', { p_code: '123456' })
    hostToken.set('g1', 'HOST')
    ok()
    await renameNight('n1', 'שם')
    expect(rpc).toHaveBeenLastCalledWith('rename_night', { p_host_token: 'ADMIN', p_night_id: 'n1', p_name: 'שם' })
    ok()
    await deleteNight('n1')
    expect(rpc).toHaveBeenLastCalledWith('delete_night', { p_admin_token: 'ADMIN', p_night_id: 'n1' })
    expect(hostToken.get('g1')).toBe('HOST')
  })

  it('an admin token the server no longer accepts is dropped, and the host token is used again', async () => {
    adminToken.set('OLD')
    hostToken.set('g1', 'HOST')
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'forbidden' } })
    await expect(renameNight('n1', 'שם')).rejects.toThrow('forbidden')
    expect(adminToken.get()).toBeNull()
    ok()
    await renameNight('n1', 'שם')
    expect(rpc).toHaveBeenLastCalledWith('rename_night', { p_host_token: 'HOST', p_night_id: 'n1', p_name: 'שם' })
  })

  it('the invite link carries the invite code and never the host token', async () => {
    hostToken.set('g1', 'HOST')
    ok('CODE')
    const url = await inviteUrl('n1', 'https://poker.example')
    expect(url).toBe('https://poker.example/n/n1?i=CODE')
    expect(url).not.toContain('HOST')
  })

  it('sitting down stores the seat on this phone, and re-buys use only its token', async () => {
    await expect(selfBuyIn('n1')).rejects.toThrow('forbidden')
    ok([{ player_id: 'p7', participant_token: 'SEAT' }])
    expect(await seatSelf('n1', 'CODE', 4, 'יוסי')).toBe('p7')
    expect(rpc).toHaveBeenLastCalledWith('seat_self', { p_invite_code: 'CODE', p_night_id: 'n1', p_seat_index: 4, p_name: 'יוסי' })
    expect(participantSeat.get('n1')).toEqual({ playerId: 'p7', token: 'SEAT' })
    expect(participantSeat.get('n2')).toBeNull()
    ok()
    await selfBuyIn('n1')
    expect(rpc).toHaveBeenLastCalledWith('self_buy_in', { p_participant_token: 'SEAT', p_night_id: 'n1' })
  })

  it('a failed sit-down stores nothing', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'seat_taken' } })
    await expect(seatSelf('n1', 'CODE', 4, 'יוסי')).rejects.toThrow('seat_taken')
    expect(participantSeat.get('n1')).toBeNull()
  })
})

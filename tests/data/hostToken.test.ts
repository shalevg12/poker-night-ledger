import { describe, it, expect, beforeEach } from 'vitest'
import { hostToken, myGroups } from '../../src/data/hostToken'

describe('hostToken', () => {
  beforeEach(() => localStorage.clear())
  it('stores per group and clears (Review Focus 5: loss leaves app viewable)', () => {
    expect(hostToken.get('g1')).toBeNull()
    hostToken.set('g1', 'abc')
    expect(hostToken.get('g1')).toBe('abc')
    expect(hostToken.get('g2')).toBeNull()
    hostToken.clear('g1')
    expect(hostToken.get('g1')).toBeNull()
  })
  it('remembers groups, most recent first, no duplicates', () => {
    myGroups.add({ id: 'a', name: 'A' })
    myGroups.add({ id: 'b', name: 'B' })
    myGroups.add({ id: 'a', name: 'A' })
    expect(myGroups.list().map((g) => g.id)).toEqual(['a', 'b'])
  })
})

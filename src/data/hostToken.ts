const key = (groupId: string) => `pnl:host:${groupId}`

export const hostToken = {
  get(groupId: string): string | null {
    try { return localStorage.getItem(key(groupId)) } catch { return null }
  },
  set(groupId: string, token: string): void {
    localStorage.setItem(key(groupId), token)
  },
  clear(groupId: string): void {
    localStorage.removeItem(key(groupId))
  },
}

const GROUPS_KEY = 'pnl:groups'
/** Groups this device has opened, for the start screen. */
export const myGroups = {
  list(): { id: string; name: string }[] {
    try { return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]') } catch { return [] }
  },
  add(g: { id: string; name: string }): void {
    const rest = myGroups.list().filter((x) => x.id !== g.id)
    localStorage.setItem(GROUPS_KEY, JSON.stringify([g, ...rest]))
  },
}

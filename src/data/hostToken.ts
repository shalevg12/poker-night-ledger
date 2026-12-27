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

const ADMIN_KEY = 'pnl:admin'
/** The system admin's token: manages every group's tables. */
export const adminToken = {
  get(): string | null {
    try { return localStorage.getItem(ADMIN_KEY) } catch { return null }
  },
  set(token: string): void { localStorage.setItem(ADMIN_KEY, token) },
  clear(): void { localStorage.removeItem(ADMIN_KEY) },
}

/** This phone may run the group's tables: as their host, or as the system admin. */
export const canManage = (groupId: string): boolean => !!(adminToken.get() ?? hostToken.get(groupId))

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

const codeKey = (groupId: string) => `pnl:recovery:${groupId}`
/** The code that moves a group's management to another phone. The server shows it once, so the admin's phone keeps it. */
export const recoveryCode = {
  get(groupId: string): string | null {
    try { return localStorage.getItem(codeKey(groupId)) } catch { return null }
  },
  set(groupId: string, code: string): void {
    localStorage.setItem(codeKey(groupId), code)
  },
}

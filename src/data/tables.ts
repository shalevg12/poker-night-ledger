import { createGroup, createNight, loadGroup, type Night, type NightStatus } from './api'
import { hostToken, myGroups } from './hostToken'

/** A table this phone opened or joined. */
export type MyTable = {
  id: string
  groupId: string
  name: string
  status: NightStatus
  createdAt: string
  openedAt: number
  /** Invite code from the link, so a guest can still sit down after reopening the app. */
  invite?: string
}

const KEY = 'pnl:tables'
const save = (list: MyTable[]) => localStorage.setItem(KEY, JSON.stringify(list))

export const myTables = {
  /** Newest table first. */
  list(): MyTable[] {
    try {
      const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as MyTable[]
      return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    } catch {
      return []
    }
  },
  get(id: string): MyTable | undefined {
    return myTables.list().find((t) => t.id === id)
  },
  /** Adds the table, or refreshes its name and status. `openedAt` and `invite` are kept unless given. */
  put(night: Pick<Night, 'id' | 'group_id' | 'name' | 'status' | 'created_at'>, extra: { openedAt?: number; invite?: string } = {}): void {
    const list = myTables.list()
    const old = list.find((t) => t.id === night.id)
    const next: MyTable = {
      id: night.id,
      groupId: night.group_id,
      name: night.name,
      status: night.status,
      createdAt: night.created_at,
      openedAt: extra.openedAt ?? old?.openedAt ?? 0,
      invite: extra.invite ?? old?.invite,
    }
    save([next, ...list.filter((t) => t.id !== night.id)])
  },
  clearInvite(id: string): void {
    save(myTables.list().map((t) => (t.id === id ? { ...t, invite: undefined } : t)))
  },
  remove(id: string): void {
    save(myTables.list().filter((t) => t.id !== id))
  },
}

export const FUN_NAMES = [
  'ליל האסים', 'פלאש בסלון', 'הבלוף הגדול', 'מלכים בלילה', 'רויאל בשכונה', 'אול אין',
  'שולחן הזהב', 'ריבר מאוחר', 'ז׳יטון אחרון', 'פול האוס בבית', 'פנים של פוקר', 'ליל הז׳וקרים',
]

export function funName(used: string[] = myTables.list().map((t) => t.name), random: () => number = Math.random): string {
  const free = FUN_NAMES.filter((n) => !used.includes(n))
  const pool = free.length ? free : FUN_NAMES
  return pool[Math.floor(random() * pool.length)]
}

/** The group new tables go to: the given one if this phone manages it, else any it manages. */
function managedGroup(preferred?: string): string | undefined {
  if (preferred && hostToken.get(preferred)) return preferred
  return myGroups.list().find((g) => hostToken.get(g.id))?.id
}

let creating: Promise<string> | null = null

/** Opens a fresh table with the defaults and returns its id. Concurrent calls share one table. */
export function newTable(preferredGroup?: string): Promise<string> {
  creating ??= create(preferredGroup).finally(() => { creating = null })
  return creating
}

async function create(preferredGroup?: string): Promise<string> {
  let groupId = managedGroup(preferredGroup)
  if (!groupId) {
    const name = 'החבורה שלי'
    const group = await createGroup(name, [])
    groupId = group.groupId
    // Remember the group before the next call, so a retry doesn't open a second one.
    myGroups.add({ id: groupId, name })
    // The server shows this code only once; keep it next to the host token.
    localStorage.setItem(`pnl:recovery:${groupId}`, group.recoveryCode)
  }
  const name = funName()
  const id = await createNight({ groupId, name, ratio: 10, defaultBuyinAgorot: 5000, endsAt: null, playerIds: [] })
  myTables.put({ id, group_id: groupId, name, status: 'open', created_at: new Date().toISOString() }, { openedAt: Date.now() })
  return id
}

/** The guest's "table of my own": the open one they already manage, or a new one. */
export async function ownTable(): Promise<string> {
  return myTables.list().find((t) => t.status !== 'closed' && hostToken.get(t.groupId))?.id ?? newTable()
}

/** Which table the app opens on: the last one used that isn't closed, else the last one used, else a new one. */
export async function startTable(): Promise<string> {
  if (myTables.list().length === 0) await importOldNights()
  const byUse = myTables.list().sort((a, b) => b.openedAt - a.openedAt)
  return (byUse.find((t) => t.status !== 'closed') ?? byUse[0])?.id ?? newTable()
}

/** Phones that used the app before tables existed only remember groups. */
async function importOldNights(): Promise<void> {
  for (const g of myGroups.list()) {
    const { nights } = await loadGroup(g.id)
    for (const n of nights.slice(0, 20)) myTables.put(n, { openedAt: Date.parse(n.created_at) })
  }
}

import type { ReactNode } from 'react'

/** Count and settlement: the table blurred behind the content, with an optional dock. */
export function DimScreen({ children, dock, pinned }: { children: ReactNode; dock?: ReactNode; pinned?: boolean }) {
  return (
    <main className={pinned ? 'dim-screen pinned' : 'dim-screen'}>
      <div className="dim-bg" aria-hidden="true"><img src="/assets/table/scene.jpg" alt="" /></div>
      <div className="dim-content">{children}</div>
      {dock && <div className="dim-dock">{dock}</div>}
    </main>
  )
}

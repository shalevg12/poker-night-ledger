import { useEffect, useState } from 'react'

const MIN_KEYBOARD_PX = 120

/**
 * Tracks the on-screen keyboard. `inset` is how much of the page it covers (iOS lays it over the page,
 * Android shrinks the page so the inset stays 0), and `open` is right on both.
 */
export function useKeyboard(): { open: boolean; inset: number } {
  const [state, setState] = useState({ open: false, inset: 0 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    let full = vv.height
    let width = window.innerWidth
    const update = () => {
      if (vv.scale > 1) return // pinch zoom, not a keyboard
      if (window.innerWidth !== width) { width = window.innerWidth; full = vv.height }
      full = Math.max(full, vv.height)
      const next = {
        open: full - vv.height > MIN_KEYBOARD_PX,
        inset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)),
      }
      setState((s) => (s.open === next.open && s.inset === next.inset ? s : next))
    }
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [])
  return state
}

import type { ReactNode } from 'react'
import { Icon } from '../ui/Icon'
import { Avatar } from '../ui/Avatar'
import { formatChips } from '../domain/money'
import type { BuyIn, Player } from '../data/api'
import type { LastBuyIn } from '../data/useNight'
import { SEATS, STACKS, BANK, stackArt } from './geometry'

export type SeatView = { player: Player; buyIns: BuyIn[]; chips: number } | null

type Props = {
  seats: SeatView[]
  /** null locks the empty seats. */
  onEmpty?: ((seat: number) => void) | null
  emptyLabel?: string
  onPlayer?: (p: Player) => void
  meId?: string
  /** The buy-in being celebrated: its seat glows and a chip slides to the bank. */
  fresh?: LastBuyIn | null
  children?: ReactNode
}

export const NO_SEATS: SeatView[] = Array(9).fill(null)

export function Scene({ seats, onEmpty, emptyLabel, onPlayer, meId, fresh, children }: Props) {
  const freshSeat = fresh ? seats.findIndex((s) => s?.player.id === fresh.playerId) : -1
  return (
    <div className="scene">
      <img className="scene-art" src="/assets/table/scene.jpg" alt="" />
      {seats.map((s, i) => {
        const art = s && stackArt(s.buyIns.length)
        return art && <img key={i} className="scene-stack" src={art.src} alt="" style={{ left: `${STACKS[i].x}%`, top: `${STACKS[i].y}%`, width: art.width }} />
      })}
      {seats.map((s, i) => {
        const at = { '--x': `${SEATS[i].x}%`, top: `${SEATS[i].y}%` } as React.CSSProperties
        if (!s) {
          return onEmpty ? (
            <button key={i} type="button" className="seat" style={at} aria-label={`כיסא ${i + 1} פנוי, ${emptyLabel}`} onClick={() => onEmpty(i)}>
              <span className="seat-empty"><Icon name="plus-gold" /></span>
            </button>
          ) : (
            <span key={i} className="seat" style={at} data-testid="seat-locked"><span className="seat-empty locked" /></span>
          )
        }
        const me = s.player.id === meId
        return (
          <button key={i} type="button" className={me ? 'seat me' : 'seat'} style={at} data-testid="seat" aria-label={`${s.player.name}, ${formatChips(s.chips)} ז׳יטונים`} onClick={() => onPlayer?.(s.player)}>
            <Avatar initial={initial(s.player.name)} colorIndex={s.player.color_index} size={46} glow={me || i === freshSeat} />
            <span className="plate">
              <bdi className="plate-name">{s.player.name}</bdi>
              <span className="plate-chips" data-testid="seat-amount">{formatChips(s.chips)}</span>
            </span>
          </button>
        )
      })}
      {freshSeat >= 0 && (
        <img
          key={fresh!.id} className="flying-chip" src="/assets/table/chip.png" alt=""
          style={{ '--from-x': `${STACKS[freshSeat].x}%`, '--from-y': `${STACKS[freshSeat].y}%`, '--to-x': `${BANK.x}%`, '--to-y': `${BANK.y}%` } as React.CSSProperties}
        />
      )}
      {children}
    </div>
  )
}

export const initial = (name: string) => [...name.trim()][0] ?? ''

/** Centre text on the felt, for the empty, missing and all-even tables. */
export function FeltMessage({ title, children, low }: { title: string; children: ReactNode; low?: boolean }) {
  return (
    <div className={low ? 'felt-message low' : 'felt-message'}>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export function LoadingScene({ label = 'פותחים שולחן…' }: { label?: string }) {
  return (
    <main className="table-screen" aria-busy="true">
      <Scene seats={NO_SEATS}>
        <img className="loading-chip" src="/assets/table/stack1.png" alt="" />
        <div className="loading-pill" role="status">{label}</div>
      </Scene>
    </main>
  )
}

export type IconName =
  | 'arrow-left' | 'check' | 'crown' | 'flag' | 'pencil' | 'pencil-gold' | 'plus' | 'plus-gold'
  | 'undo' | 'user-minus' | 'whatsapp' | 'wifi-off' | 'x'

/** Decorative; the control around it carries the label. */
export function Icon({ name }: { name: IconName }) {
  return <span className="icon" aria-hidden="true"><img src={`/assets/table/${name}.svg`} alt="" /></span>
}

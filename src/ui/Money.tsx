import { formatShekels } from '../domain/money'
import type { Agorot } from '../domain/types'

/** An amount that keeps its order (sign, ₪, digits) inside Hebrew text. */
export function Money({ agorot, signed }: { agorot: Agorot; signed?: boolean }) {
  return <bdi dir="ltr">{formatShekels(agorot, { signed })}</bdi>
}

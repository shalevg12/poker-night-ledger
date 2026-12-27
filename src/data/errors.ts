/** Server error codes that mean something to a person. Anything else is a connection or unexpected failure. */
const CODES = ['forbidden', 'not_found', 'closed', 'not_open', 'bad_seat', 'seat_taken', 'bad_name', 'name_taken', 'not_in_night', 'bad_ratio', 'bad_amount', 'unbalanced', 'bad_status', 'not_seated', 'bad_chips', 'bad_payment', 'chips_left', 'has_history', 'ratio_locked', 'table_full'] as const
export type ErrorCode = (typeof CODES)[number] | 'network' | 'config' | 'unknown'

export function errorCode(e: unknown): ErrorCode {
  const message = (e as Error)?.message ?? ''
  const code = CODES.find((c) => c === message)
  if (code) return code
  if (message.startsWith('Missing VITE_SUPABASE')) return 'config' // see supabase.ts
  return !navigator.onLine || /fetch|network|load failed/i.test(message) ? 'network' : 'unknown'
}

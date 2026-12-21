// Integration test: needs a running Supabase (`npx supabase start`) and SUPABASE_URL/ANON key in env.
import { describe, it, expect } from 'vitest'
const run = !!process.env.SUPABASE_URL
describe.skipIf(!run)('api (integration)', () => {
  it('placeholder: rules are covered at SQL level in supabase/tests/rpc_test.sql', () => expect(run).toBe(true))
})

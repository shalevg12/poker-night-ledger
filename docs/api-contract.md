# API contract — Poker Night Ledger

Owned by the backend; the frontend builds against it. Schema lives in `supabase/migrations/`. Client wrappers live in `src/data/api.ts`.

**2026-12 (migration `0003_table_first`):** additive. No existing RPC changed its signature. `create_night` now also assigns seats 0–8 to the first 9 players, in the order given. `add_buy_in` and `set_count` now lock the night, so neither can land after a removal or a close. **Run the migration before deploying the new client**, which reads `seat_index`.

## Conventions

- Money is integer **agorot** (₪50 = `5000`). Chips are integers: `chips = agorot * ratio / 100`.
- There are no accounts. Every call uses the anon key, and writes are authorized by a secret argument:

| Secret | Who holds it | Where it comes from | Client storage |
|---|---|---|---|
| Host token | Admin's phone | `create_group`, `claim_host` | `pnl:host:<groupId>` |
| Invite code | Anyone with the link | `get_invite_code` | in the URL |
| Participant token | Phone that took the seat | `seat_self` | `pnl:seat:<nightId>` |

- Errors arrive as `error.message`: one of the codes listed per call. The older RPCs (`create_night`, `add_buy_in`, `set_count`) return a raw Postgres constraint message for an out-of-range number, so validate those in the client.
- The server stores only hashes of host and participant tokens. The invite code is stored as is, because the admin has to be able to share it again. None of them are readable by clients.

## Invite URL

`<origin>/n/<nightId>?i=<inviteCode>`

- It never contains the host token. Holding the link lets someone view the table and take one or more empty seats, nothing else.
- The code is needed because nights are publicly listable (see below), so a night id alone must not allow sitting down.
- WhatsApp share: `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`

## Tables (read-only)

RLS: anyone with the anon key can read every row of these tables; nobody can write directly.

| Table | Columns |
|---|---|
| `groups` | `id, name, created_at` only. `select *` fails |
| `players` | `id, group_id, name, color_index` |
| `nights` | `id, group_id, name, ratio, default_buyin_agorot, ends_at, status, created_at` |
| `night_players` | `night_id, player_id, seat_index, joined_at` |
| `buy_ins` | `id, night_id, player_id, agorot, created_at` |
| `counts` | `night_id, player_id, chips` |

- `status`: `open` → `counting` → `closed`. The admin can go back from `counting` to `open`. `closed` is final.
- `seat_index`: 0–8, unique per night. It is null for players beyond the 9th in a night created with a longer list. They can't be moved to a seat later, so the client must still list them.
- `participant_tokens` and `night_invites` are not readable.

```ts
await supabase.from('night_players').select('player_id,seat_index,joined_at').eq('night_id', nightId)
```

### Realtime

`nights`, `night_players`, `players`, `buy_ins` and `counts` are published.

- Undo and remove arrive as `DELETE` events. Supabase does not filter `DELETE` events and sends only the primary key, so subscribe to `DELETE` without a filter and match on `id` (`buy_ins`) or `night_id` + `player_id` (`night_players`, `counts`).
- `players` has no `night_id`. Filter it by `group_id`.

## Admin RPCs (host token)

All return `forbidden` for a wrong token. Calls on a night also return `not_found` for an unknown night, and `closed` once it is closed unless noted.

| RPC | Arguments | Returns | Other errors |
|---|---|---|---|
| `create_group` | `p_name, p_players text[]` (no token needed) | `[{group_id, host_token, recovery_code}]` | |
| `claim_host` | `p_group_id, p_recovery_code` (no token needed) | new host token, or `null` if wrong or locked out | |
| `add_player` | `p_host_token, p_group_id, p_name` | player id (roster only, not seated) | |
| `create_night` | `p_host_token, p_group_id, p_name, p_ratio, p_default_buyin_agorot, p_ends_at, p_player_ids uuid[]` | night id | |
| `get_invite_code` | `p_host_token, p_night_id` | invite code; the same one every time; works on closed nights | |
| `seat_player` | `p_host_token, p_night_id, p_seat_index, p_name` | player id | `bad_seat`, `seat_taken`, `bad_name`, `name_taken` |
| `add_buy_in` | `p_host_token, p_night_id, p_player_id, p_agorot` | nothing | `not_in_night` |
| `undo_buy_in` | `p_host_token, p_buy_in_id` | nothing | `not_found` if already undone |
| `rename_player` | `p_host_token, p_player_id, p_name` | nothing | `not_found`, `bad_name`, `name_taken`; no `closed` check |
| `remove_player_from_night` | `p_host_token, p_night_id, p_player_id` | nothing | `not_in_night` |
| `rename_night` | `p_host_token, p_night_id, p_name` | nothing | `bad_name` |
| `update_night_settings` | `p_host_token, p_night_id, p_ratio, p_default_buyin_agorot, p_ends_at` | nothing | `bad_ratio` (allowed: 5, 10, 20, 100), `bad_amount` |
| `set_count` | `p_host_token, p_night_id, p_player_id, p_chips` | nothing | `not_in_night` |
| `set_night_status` | `p_host_token, p_night_id, p_status` | nothing | `bad_status`, `unbalanced` |

Behavior worth knowing:

- **Seating** records the default buy-in in the same transaction. Don't call `add_buy_in` after it.
- **Names** are trimmed, stripped of invisible direction marks, and must be 1–40 characters (`seat_player`, `seat_self` and the renames). Seating a name already at the table, or renaming to a name anyone in the group already has, returns `name_taken`, so "who pays whom" is never ambiguous.
- **Returning players:** seating a name that is already on the group's roster reuses that player, so the leaderboard keeps one row per person.
- **Removing a player is a correction, not a cash-out.** It deletes their buy-ins and count for this night and revokes their participant token. Confirm with the admin first. The person stays on the group's roster.
- **Renaming a player** applies to the whole group, including past nights.
- **Settings** are replaced together, so send all three. `p_ends_at: null` means no end time. Existing buy-ins keep their shekel amounts, so a new ratio changes their chip value.

```ts
await supabase.rpc('seat_player', { p_host_token, p_night_id, p_seat_index: 3, p_name: 'דני' })
await supabase.rpc('add_buy_in', { p_host_token, p_night_id, p_player_id, p_agorot: 5000 })
await supabase.rpc('undo_buy_in', { p_host_token, p_buy_in_id })
await supabase.rpc('rename_player', { p_host_token, p_player_id, p_name: 'דניאל' })
await supabase.rpc('remove_player_from_night', { p_host_token, p_night_id, p_player_id })
await supabase.rpc('rename_night', { p_host_token, p_night_id, p_name: 'ליל האסים' })
await supabase.rpc('update_night_settings', { p_host_token, p_night_id, p_ratio: 10, p_default_buyin_agorot: 5000, p_ends_at: null })
const { data: code } = await supabase.rpc('get_invite_code', { p_host_token, p_night_id })
```

New table with the defaults: `create_group(name, [])`, then `create_night` with ratio `10`, buy-in `5000`, `p_ends_at: null` and `p_player_ids: []`.

## System admin RPCs (migration `0004_system_admin`)

One code manages every group. An admin token is accepted wherever `p_host_token` is.

| RPC | Arguments | Returns | Other errors |
|---|---|---|---|
| `claim_admin` | `p_code` | admin token, or `null` if wrong, locked out (10 wrong codes, 15 minutes) or no code is set | |
| `delete_night` | `p_admin_token, p_night_id` | nothing; deletes the night in any status with its buy-ins and counts | `forbidden` (a host token isn't enough), `not_found` |

Set or change the code only in the SQL editor, never in the repository: `select set_admin_code('<6 digits>');`. Changing it signs every admin out.

## Planned: leaving the table (migration `0005_leave_table`, not built yet)

Additive. **Run it before merging the client that uses it.**

Data:
- `night_players.left_at timestamptz` (null = still playing; a player who left has no `seat_index`).
- `cash_outs` (read-only to clients): `id, night_id, player_id, chips, status ('pending' | 'approved'), pay_player_id, pay_agorot, pay_direction ('paid' | 'received'), created_at, approved_at`. At most one `pending` per player. The three `pay_` columns are all set or all null. Added to Realtime.

Money rules, checked by the server when recording and again when approving:
- `0 <= p_chips <=` chips on the table (all chips bought minus approved cash-outs).
- `balance = (approved cash-out chips + p_chips) * 100 / ratio - buy-ins + already paid - already received`.
- A payment needs `p_pay_agorot` in `1..abs(balance)`, another player of this night, and direction `paid` when `balance < 0`, `received` when `balance > 0`.

| RPC | Arguments | Returns | Errors |
|---|---|---|---|
| `request_leave` | `p_participant_token, p_night_id, p_chips, p_pay_player_id, p_pay_agorot, p_pay_direction` | cash-out id (`pending`) | `forbidden`, `not_open`, `not_seated`, `pending_leave`, `bad_chips`, `bad_payment` |
| `cancel_leave_request` | `p_participant_token, p_night_id` | nothing | `not_found` |
| `stand_up_player` | `p_host_token, p_night_id, p_player_id`, then as above | cash-out id (`approved`) | as above |
| `approve_leave` | `p_host_token, p_cash_out_id` | nothing | `not_found`, `closed`, `not_open`, `bad_chips`, `bad_payment` |
| `reject_leave` | `p_host_token, p_cash_out_id` | nothing (deletes the request) | `not_found` |
| `cancel_leave` | `p_host_token, p_cash_out_id` | nothing; seats the player again (same seat if free) | `not_found`, `closed` |
| `return_self` | `p_participant_token, p_night_id, p_seat_index` | nothing; new default buy-in | `forbidden`, `not_open`, `seat_taken`, `bad_seat` |

Changes to existing calls:
- `set_night_status`: `counting` fails with `pending_leave` while a request waits; `closed` balances counted chips **plus** approved cash-out chips.
- `seat_player` with the name of a player who left seats them again with a new buy-in. `seat_self` with that name returns `name_taken`.
- `add_buy_in` and `self_buy_in`: `not_seated` for a player who left; `self_buy_in` also `pending_leave`.
- `set_count`: `not_seated` for a player who left.
- `update_night_settings`: `ratio_locked` if the ratio changes after someone left.
- `remove_player_from_night`: `has_history` for a player with a cash-out or named in a payment.

## Participant RPCs

Both need the night to be `open`: they return `not_open` while the admin is counting and `closed` after that.

| RPC | Arguments | Returns | Other errors |
|---|---|---|---|
| `seat_self` | `p_invite_code, p_night_id, p_seat_index, p_name` | `[{player_id, participant_token}]` | `forbidden`, `bad_seat`, `seat_taken`, `bad_name`, `name_taken` |
| `self_buy_in` | `p_participant_token, p_night_id` | nothing | `not_found`, `forbidden` |

- `self_buy_in` takes no player or amount: the player comes from the token and the amount from the night's default.
- The participant token is returned once and works for that night only. If the phone loses it, or the admin seated that player, only the admin can record their re-buys.
- `forbidden` from `self_buy_in` on a phone that has a stored seat means the admin removed that player. Clear the stored seat.

```ts
const { data } = await supabase.rpc('seat_self', { p_invite_code, p_night_id, p_seat_index: 4, p_name: 'יוסי' })
const { player_id, participant_token } = data[0]
await supabase.rpc('self_buy_in', { p_participant_token: participant_token, p_night_id })
```

## Tests

With all migrations applied, run every file in `supabase/tests/` using `psql -v ON_ERROR_STOP=1 -f <file>`. Each ends with `ALL PASSED` and rolls back.

`supabase/setup.sql` is all migrations concatenated, for a **new** project only. An existing project needs just the migrations it is missing.

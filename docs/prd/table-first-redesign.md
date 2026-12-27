# PRD — Table-first redesign

Product: Poker Night Ledger (`shalevg12/poker-night-ledger`)
Owner: Shalev (CEO) · Date: 2026-12-21 · Status: approved by Shalev in chat

## Problem

The app spreads a poker night across several screens (Start → New night → Live table → Count → Settlement). For a real game around a physical table, the host wants almost everything to happen in **one place**: the table.

## Goal

Everything about a night happens on one 3D poker table. You fill seats, record buy-ins and finish the night from that screen, using minimal surrounding UI.

## Users

- **Admin:** whoever opened the table. Identified by the existing host token stored on their phone; no accounts or login.
- **Participant:** a friend who joins through a WhatsApp link.

## Requirements

### 1. Table is the home screen
- A night is run from the table screen; section 2 says what the app opens on. The visual reference is the Figma "Generated Image" of a dark, premium, lit oval table with a green felt and leather rail, in portrait (864×1536).
- **Visual direction:** a rich 3D table; the surrounding UI is minimal, with few windows and everything done from this screen. This keeps Shalev's earlier "premium casino / live 3D table" decision.
- Hebrew, right-to-left, mobile portrait first.

### 2. Opening the app and opening a table
*Updated 2026-12-27: tables are no longer created automatically.*

- The app always opens on an **empty table with a big "+"**. Only pressing it opens a table, with an invented, fun name. The name shows at the top of the screen.
- **All active tables, everyone's**, show in the scroller at the top (section 8), also on a phone that has no link. Active means open or being counted, and opened less than **24 hours** ago. Tapping one opens it to watch.
- The "+" is there whether or not other tables are active.
- A table open for more than 24 hours isn't shown. Its link still works.
- Anyone can watch any table. Whoever isn't the admin and has no invite sees "כדי להתיישב, בקשו מהמנהל קישור הזמנה".
- The admin can close an **empty** table too: "סיום" asks to confirm and closes it without a count. It gets no settlement and isn't listed among the ended nights.
- A **pencil** next to the name lets the admin rename the table and edit its settings. Only the admin sees the pencil.
- Defaults: **₪1 = 10 chips**, **buy-in ₪50**, no end time.

### 3. Seats
- **9 seats** (a professional full-ring table). The reference image shows 8 chairs, so the design team adjusts it to 9.
- Every empty seat shows a **"+"** button.
- Admin taps "+" → types a name → the player is seated with the default buy-in recorded.
- Participant (via link) taps "+" on an empty seat → types their own name → they are seated with the default buy-in recorded.
- A seated player shows their name and chip stack on the table.

### 4. Invites
- Admin can share a **WhatsApp invite link** to the table (`https://wa.me/?text=…` with the table URL).
- Opening the link shows the same table. The participant can sit down and record **their own** buy-ins.

### 5. Re-buys
- A player's own re-buy asks for confirmation (section 9).
- Tap a seated player → **"+ ₪50"** re-buy (the table's default amount) in one tap. Admins can enter another amount.
- Admin: for any player. Participant: only for themselves.

### 6. Admin corrections
- Undo a buy-in, remove a player from the table, rename a player.

### 7. End of game
- Admin taps **"End game"** → chip count → settlement (who pays whom). This reuses the existing Count and Settlement logic.

### 8. Tables list (top-left)
*Updated 2026-12-27.*

- A horizontal scroller at the top-left shows the same **active** tables as section 2, everyone's. The one on screen is highlighted. A table that ended leaves the scroller.
- It appears on the opening screen, the table, the count, the settlement and the leaderboard.
- Each button shows the **table's name**, not its date. A long name is cut with an ellipsis.
- Tapping a table opens it. Tapping the one on screen, or arriving at an open one from another table's scroller, shows its details: participants, who joined when, and how much each bought in (total and per buy-in). A table being counted opens on its count.
- Whoever only **watches** a table (not the admin, not seated, no invite) sees a **"+"** at the start of the scroller instead of the crown. It opens a new table of their own. The crown moves next to the table's name, on its left.
- The crown at the start of the scroller opens the group's leaderboard. **Ended nights** and their settlements are reached there, under "ערבים".
- **"ערב חדש"** in the leaderboard (admin only) opens a new, empty table with the defaults from section 2, like everywhere else in the app. A guest sees "יש לי קוד שחזור למנהל" there instead, which moves the management to their phone.

### 9. Payments, re-buy confirmation and leaving the table
*Added 2026-12-27. Status: waiting for approval, not built yet.*

**No cash box.** All money moves by Bit, directly between players. The app only records it. Wording that says "קופה" changes to "על השולחן": the felt shows the chips that are on the table now.

**Re-buy confirmation.** A player's own "עוד ₪50" asks first: "להוסיף כניסה של ₪50?" with "סך הכול הכניסות שלך יהיו ₪X" (all their buy-ins tonight), "כן, להוסיף" and "ביטול". The admin's re-buy stays one tap.

**Leaving.** A player has "לקום" for themselves only. The admin has "להקים" in every player's sheet.
1. *Chips:* how many the player has, from 0 up to the chips on the table. The app shows the profit or loss against their buy-ins.
2. *"כבר העברתם כסף?"* Default "לא, נתחשבן בסוף הערב". Otherwise "העברתי בביט ל..." (when they owe) or "קיבלתי בביט מ..." (when they are owed), with one player and an amount, up to the full sum. Skipped when nothing is owed either way.

**Approval.** A player's "לקום" is a request: nothing changes until the admin approves. Meanwhile the player sees "מחכים לאישור המנהל" with "ביטול הבקשה", and can't re-buy. The admin approves or rejects. "להקים" by the admin takes effect at once. The count can't start while a request is waiting.

**After leaving.** The seat is free, the buy-ins stay, and the chips leave the table. The player is listed under "קמו מהשולחן" in the table details.
- **Coming back** is a new buy-in; the earlier result is kept. It can be done from the same phone ("+" on a free seat), or by the admin seating the same name.
- **"ביטול קימה"** (admin, while the night isn't closed) undoes one recorded by mistake, including its payment.
- **"הסרה"** stays for mistakes only: it erases the player's buy-ins from the night. It isn't offered for someone who left or is part of a payment (cancel the leave first).
- The chip ratio can't be changed once someone has left.

**Count.** Only players at the table are counted. The night balances when their chips plus the chips that left with others equal all chips bought. If it doesn't, the admin can cancel a leave and record it again.

**Settlement.**
- A player's result = chips they left with + chips at the end − buy-ins.
- Who still pays = result + what they already paid − what they already received. "מי משלם למי" is built from that, so both sides of an earlier payment are offset, also when the receiver ends up losing.
- Payments made are listed under "כבר הועבר בביט".
- The leaderboard uses results only. Payments don't change it.

**Cases the tests must cover** (1 chip = ₪0.10; A leaves, B and C play on; every case must sum to zero):

| Case | Results A / B / C | Already paid | Still to pay |
|---|---|---|---|
| Leaves losing, nothing paid | −70 / +40 / +30 | none | A→B 40, A→C 30 |
| Leaves losing, paid in full | −70 / +40 / +30 | A→B 70 | B→C 30 |
| Leaves winning, nothing paid | +80 / −10 / −70 | none | C→A 70, B→A 10 |
| Leaves winning, part paid | +80 / −10 / −70 | C→A 30 | C→A 40, B→A 10 |
| Paid someone who then lost | −70 / −30 / +100 | A→B 70 | B→C 100 |
| Comes back after leaving | −30 / +30 / 0 | A→B 70 | B→A 40 |

## Permissions summary

| Action | Admin | Participant (own phone) |
|---|---|---|
| Rename table and edit settings | ✅ | ❌ |
| Seat someone via "+" | ✅ anyone | ✅ themselves only |
| Re-buy | ✅ anyone, any amount | ✅ themselves, default amount |
| Undo buy-in, remove or rename player | ✅ | ❌ |
| Leave the table | ✅ anyone ("להקים") | ✅ themselves, with admin approval |
| Cancel a leave | ✅ | ❌ (only their own waiting request) |
| End game | ✅ | ❌ |
| View table and details | ✅ | ✅ |

**System admin** *(added 2026-12-27)*: "כניסת אדמין" on the opening screen asks for one 6-digit code. Whoever enters it can do everything the admin of any table can, and only they can **delete** a table, active or ended. Deleting asks to confirm, and removes the night from the leaderboard. The phone stays signed in until "יציאה", or until the code is changed. The code is checked on the server and isn't written in this repository, which is public.

## Technical notes (for backend and frontend)

- The existing model already has `groups` (host token), `players`, `nights`, `night_players`, `buy_ins` and `counts`, with all writes going through host-token RPCs.
- New: a **participant token**. When a participant seats themselves, the server returns a per-player token stored on their phone. Their re-buys are checked against it, so a link holder can't buy in for others.
- New RPCs: rename night, update night settings, remove player from night, rename player, undo (delete) a buy-in, all admin-only. Also seat-self and self-buy-in, which are participant-scoped.
- Seat index per player per night (0–8).
- Invite link: a URL to the night that is safe to share and never contains the host token.
- Update `docs/api-contract.md` with all of the above.

## Out of scope

Accounts and login, in-app card play, moving money (the app only records Bit transfers that players made themselves).

## Suggested cards

1. `team:design`: 9-seat table screen with all states (empty, seats filled, buy-in sheet, admin pencil and settings, tables scroller and details, end game), in the Poker Night Figma file.
2. `team:backend`: participant token, seat index, new admin and participant RPCs, and the invite URL, plus the contract update.
3. `team:frontend`: table-first app shell, auto-create table, seats and "+", buy-ins, tables scroller, WhatsApp share, end-game wiring. Depends on 1 and 2.

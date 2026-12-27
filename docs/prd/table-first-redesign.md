# PRD — Table-first redesign

Product: Poker Night Ledger (`shalevg12/poker-night-ledger`)
Owner: Shalev (CEO) · Date: 2026-12-21 · Status: approved by Shalev in chat

## Problem

The app spreads a poker night across several screens (Start → New night → Live table → Count → Settlement). For a real game around a physical table, the host wants almost everything to happen in **one place**: the table.

## Goal

Opening the app drops you straight onto a 3D poker table. You fill seats, record buy-ins and finish the night from that screen, using minimal surrounding UI.

## Users

- **Admin:** whoever opened the table. Identified by the existing host token stored on their phone; no accounts or login.
- **Participant:** a friend who joins through a WhatsApp link.

## Requirements

### 1. Table is the home screen
- The app opens on the table screen. The visual reference is the Figma "Generated Image" of a dark, premium, lit oval table with a green felt and leather rail, in portrait (864×1536).
- **Visual direction:** a rich 3D table; the surrounding UI is minimal, with few windows and everything done from this screen. This keeps Shalev's earlier "premium casino / live 3D table" decision.
- Hebrew, right-to-left, mobile portrait first.

### 2. Auto-created table
- If this phone has no active table, the app creates one automatically with an invented, fun name. The name shows at the top of the screen.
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
- Tap a seated player → **"+ ₪50"** re-buy (the table's default amount) in one tap. Admins can enter another amount.
- Admin: for any player. Participant: only for themselves.

### 6. Admin corrections
- Undo a buy-in, remove a player from the table, rename a player.

### 7. End of game
- Admin taps **"End game"** → chip count → settlement (who pays whom). This reuses the existing Count and Settlement logic.

### 8. Tables list (top-left)
*Updated 2026-12-27.*

- A horizontal scroller at the top-left shows the **active** tables this phone opened or joined: open or being counted. The one on screen is highlighted. A table that ended leaves the scroller.
- Each button shows the **table's name**, not its date. A long name is cut with an ellipsis.
- Tapping a table opens it. Tapping the one on screen, or arriving at an open one from the scroller, shows its details: participants, who joined when, and how much each bought in (total and per buy-in). A table being counted opens on its count.
- The crown at the start of the scroller opens the group's leaderboard. **Ended nights** and their settlements are reached there, under "ערבים".
- **"ערב חדש"** in the leaderboard (admin only) opens a new, empty table with the defaults from section 2, like everywhere else in the app. A guest sees "יש לי קוד שחזור למנהל" there instead, which moves the management to their phone.

## Permissions summary

| Action | Admin | Participant (own phone) |
|---|---|---|
| Rename table and edit settings | ✅ | ❌ |
| Seat someone via "+" | ✅ anyone | ✅ themselves only |
| Re-buy | ✅ anyone, any amount | ✅ themselves, default amount |
| Undo buy-in, remove or rename player | ✅ | ❌ |
| End game | ✅ | ❌ |
| View table and details | ✅ | ✅ |

## Technical notes (for backend and frontend)

- The existing model already has `groups` (host token), `players`, `nights`, `night_players`, `buy_ins` and `counts`, with all writes going through host-token RPCs.
- New: a **participant token**. When a participant seats themselves, the server returns a per-player token stored on their phone. Their re-buys are checked against it, so a link holder can't buy in for others.
- New RPCs: rename night, update night settings, remove player from night, rename player, undo (delete) a buy-in, all admin-only. Also seat-self and self-buy-in, which are participant-scoped.
- Seat index per player per night (0–8).
- Invite link: a URL to the night that is safe to share and never contains the host token.
- Update `docs/api-contract.md` with all of the above.

## Out of scope

Accounts and login, in-app card play, payments.

## Suggested cards

1. `team:design`: 9-seat table screen with all states (empty, seats filled, buy-in sheet, admin pencil and settings, tables scroller and details, end game), in the Poker Night Figma file.
2. `team:backend`: participant token, seat index, new admin and participant RPCs, and the invite URL, plus the contract update.
3. `team:frontend`: table-first app shell, auto-create table, seats and "+", buy-ins, tables scroller, WhatsApp share, end-game wiring. Depends on 1 and 2.

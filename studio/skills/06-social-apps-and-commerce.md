---
id: social-apps-and-commerce
title: Everyday Consumer, Social & Commerce Blueprints
version: 1.0.0
layer: auto
priority: 80
chains: onyx-1, gno-0.9
axis: domain
tags: social, guestbook, loyalty, event, ticket, commerce, bounty
requires: interrealm-security
excludes: dex-amm, stablecoin-vault
summary: Ready-to-use Gno patterns for loyalty cards, event RSVP/tickets, guestbooks, marketplaces, and club trackers.
triggers: guestbook, social, post, comment, forum, blog, loyalty, stamp, punch, reward, event, ticket, rsvp, club, membership, leaderboard, quiz, task, marketplace, listing, catalog, directory, coffee, shop, store, 방명록, 커뮤니티, 이벤트, 티켓, 멤버십, 포인트
---
# Everyday Consumer, Social & Commerce Blueprints

Use these proven domain structures when non-technical creators describe real-world community or business tools:

## 1. Shop Loyalty Punch Card (`loyalty_club`)
- State: `owner address` (set in `init(cur realm)`), `stampsNeeded int` (default `8`), ordered `members []address`, `cardMap map[address]*LoyaltyCard` (`Stamps int`, `Redeemed int`, `JoinedHeight int64`).
- Actions:
  - `JoinClub(cur realm)` -> creates zero-stamp card for caller (idempotent or friendly error if already member).
  - `AddStamp(cur realm, customer address, count int)` -> owner-only (`AssertOriginCall`), increments stamps.
  - `RedeemReward(cur realm)` -> member with `Stamps >= stampsNeeded` deducts `stampsNeeded` stamps and increments `Redeemed`.
- `Render()`: SVG progress card showing total members, rewards claimed, and current stamp leaders.

## 2. Event RSVP & Ticket Check-In (`event_pass`)
- State: `organizer address`, `Event { ID int; Title string; Venue string; MaxSeats int; TicketUgnot int64; Attendees []address }`, lookup `registered map[string]bool`, `checkedIn map[string]bool`.
- Actions:
  - `CreateEvent(cur realm, title, venue string, maxSeats int, ticketUgnot int64)`
  - `ReserveSeat(cur realm, eventID int)` -> verifies capacity (`len(e.Attendees) < e.MaxSeats`), prevents duplicate RSVP, and if `e.TicketUgnot > 0`, verifies `unsafe.OriginSend().AmountOf("ugnot") >= e.TicketUgnot`.
  - `CheckIn(cur realm, eventID int, attendee address)` -> organizer marks attendee checked in.
- `Render()`: Live seats remaining badge (`Reserved / MaxSeats`) + `[Reserve Seat](?help&__func=ReserveSeat)` CTA.

## 3. Team Micro-Bounty & Task Board (`task_bounties`)
- State: `Task { ID int; Creator address; Title string; RewardUgnot int64; Status string; Assignee address; ProofURL string }`.
- Status lifecycle: `"OPEN"` -> `"SUBMITTED"` -> `"PAID"` (or `"CANCELLED"`).
- Always keep creator verification + checks-effects-interactions when releasing `ugnot` payouts via `banker.NewBanker(banker.BankerTypeRealmSend, cur)`.

## 4. Directory / Community Guestbook / Leaderboard (`community_board`)
- Validate non-empty strings, sanitize Markdown table pipes (`strings.ReplaceAll(s, "|", "/")`), cap per-entry length (200–500 chars), and slice `Render()` loops safely (`maxShow := 25`) so high traffic never bloats gas on reads.

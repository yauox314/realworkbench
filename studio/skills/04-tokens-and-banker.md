---
id: tokens-and-banker
title: Tokens, Balances & chain/banker on Onyx
version: 2.0.0
layer: auto
priority: 88
chains: onyx-1, gno-0.9
axis: primitive
tags: banker, ugnot, coins, balances, treasury
requires: interrealm-security
excludes: 
summary: Safe ugnot deposits via chain/runtime/unsafe, 2-arg banker.NewBanker payouts, and IssueCoins unit tests.
triggers: token, coin, ugnot, gnot, banker, balance, pay, payment, tip, donate, donation, fund, crowdfund, vault, piggy, savings, escrow, bounty, prize, reward, deposit, withdraw, treasury, split, expense, fee, stake, buy, sell, shop, raffle, 토큰, 결제, 기부, 펀드, 금고, 후원
---
# Tokens, Balances, and chain/banker on Onyx

## 1. Receiving & Inspecting Sent `ugnot`
Use `"chain/runtime/unsafe"` paired with `runtime.AssertOriginCall()` and `cur.Previous().IsUserCall()` (NEVER legacy `std.GetBanker()` or nonexistent `banker.OriginSend()`):
```go
import (
    "chain/runtime"
    "chain/runtime/unsafe"
)

func Deposit(cur realm) int64 {
    runtime.AssertOriginCall()
    if !cur.Previous().IsUserCall() {
        panic("direct user call required")
    }
    sent := unsafe.OriginSend()
    ugnotAmt := sent.AmountOf("ugnot")
    if ugnotAmt <= 0 {
        panic("deposit must include positive ugnot")
    }
    caller := cur.Previous().Address()
    balances[caller] += ugnotAmt
    return balances[caller]
}
```

## 2. Reading Balances & Sending `ugnot` Out From a Realm
- **Read-only balance queries** (safe inside `Render()` and non-crossing helpers):
  `ro := banker.NewReadonlyBanker()` -> `ro.GetCoin(addr, "ugnot")` or `ro.GetCoins(addr)`.
- **Sending coins out of a realm**: pass `cur` as the 2nd argument to `banker.NewBanker(banker.BankerTypeRealmSend, cur)` and use `cur.Address()` (NOT `runtime.CurrentRealm()`), following strict checks-effects-interactions order:
```go
import (
    "chain"
    "chain/banker"
    "chain/runtime"
)

func Withdraw(cur realm, amount int64) {
    runtime.AssertOriginCall()
    if amount <= 0 {
        panic("amount must be positive")
    }
    caller := cur.Previous().Address()
    bal := balances[caller]
    if bal < amount {
        panic("insufficient balance")
    }

    // Update state BEFORE sending coins (Checks-Effects-Interactions)
    balances[caller] = bal - amount

    realmAddr := cur.Address()
    b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
    b.SendCoins(realmAddr, caller, chain.Coins{{Denom: "ugnot", Amount: amount}})
}
```

## 3. Unit Testing Banker Flows in `*_test.gno`
In unit tests (`func TestDepositWithdraw(cur realm, t *testing.T)`):
- Set caller context with `testing.SetRealm(testing.NewUserRealm(alice))`.
- Simulate incoming coins with `testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` before calling `Deposit(cross(cur))`, and `defer testing.SetOriginSend(nil)` afterward.
- **Critical GnoVM Test Rule:** `testing.SetOriginSend(...)` alone checks the sent coins record but does NOT automatically fund the realm's bank balance for subsequent `SendCoins` withdrawals in unit tests — ALWAYS also fund the realm address via `testing.IssueCoins(cur.Address(), chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` before testing withdrawals!
- Display user-friendly units in `Render()`: show both GNOT readability (`1 GNOT = 1,000,000 ugnot`) or exact `ugnot` integer amounts clearly.

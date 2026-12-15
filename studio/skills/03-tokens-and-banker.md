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

    // Update state BEFORE sending coins
    balances[caller] = bal - amount

    realmAddr := cur.Address()
    b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
    b.SendCoins(realmAddr, caller, chain.Coins{{Denom: "ugnot", Amount: amount}})
}
```

## 3. Testing Banker Flows in `*_test.gno`
In unit tests (`func TestDepositWithdraw(cur realm, t *testing.T)`):
- Set caller context with `testing.SetRealm(testing.NewUserRealm(alice))`.
- Simulate incoming coins with `testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` before calling `Deposit(cross(cur))`, and `defer testing.SetOriginSend(nil)` afterward.
- When testing `Withdraw` / `SendCoins` out of the realm, note that `testing.SetOriginSend(...)` alone does not credit the realm's bank balance in unit tests — also fund the realm address via `testing.IssueCoins(cur.Address(), chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` if you test withdrawing coins.

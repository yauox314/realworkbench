# Tokens, Balances, and chain/banker on Onyx

## 1. Receiving & Inspecting Sent `ugnot`
Use `chain/banker` and `chain` (NOT legacy `std.GetBanker()`):
```go
import (
    "chain"
    "chain/banker"
    "chain/runtime"
)

func Deposit(cur realm) int64 {
    runtime.AssertOriginCall()
    sent := banker.OriginSend()
    ugnotAmt := sent.AmountOf("ugnot")
    if ugnotAmt <= 0 {
        panic("deposit must include positive ugnot")
    }
    caller := cur.Previous().Address()
    balances[caller] += ugnotAmt
    return balances[caller]
}
```

## 2. Sending `ugnot` Out From a Realm
Create a realm-send banker bound to the current realm address and enforce strict checks-effects-interactions order:
```go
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

    realmAddr := runtime.CurrentRealm().Address()
    b := banker.NewBanker(banker.BankerTypeRealmSend)
    b.SendCoins(realmAddr, caller, chain.Coins{{Denom: "ugnot", Amount: amount}})
}
```

## 3. Testing Banker Flows in `*_test.gno`
In unit tests, pair `testing.SetRealm(testing.NewUserRealm(alice))` with `testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` before calling `Deposit(cross(cur))`, and reset origin send with `testing.SetOriginSend(nil)` afterward.

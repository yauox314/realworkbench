---
id: dex-amm
title: DEX & Constant-Product AMM Pools
version: 1.0.0
layer: auto
priority: 89
chains: onyx-1, gno-0.9
axis: domain
tags: dex, swap, amm, liquidity, pool, exchange, trade
requires: tokens-and-banker, defi-security-invariants, interrealm-security
excludes: governance-and-daos, social-apps-and-commerce, grc20-grc721-assets
summary: Self-contained x*y=k AMM pool with 30bps fee, LP share locking, slippage protection, and SVG reserve chart.
triggers: dex, swap, amm, liquidity, pool, exchange, trading, pair, market maker, slippage, lp, 거래소, 스왑, 유동성
---
# DEX & Constant-Product AMM Pools (Gno 0.9 / Onyx MVP)

When a user asks to build a DEX, token swap, AMM, or liquidity pool, build a **clean, self-contained Constant-Product (`x * y = k`) AMM realm MVP** that passes real `gno test` immediately without broken external cross-realm dependencies.

## 1. Core State Model
Track an explicit pair (`tokenASymbol`, `tokenBSymbol`, e.g., `"GNOT"` and `"USDX"` or customizable names) with deterministic reserves, LP shares ledger, fee bps (default `30` = `0.30%`), and admin pause guard:
```go
const (
    feeBps       int64 = 30
    bpsScale     int64 = 10000
    minLiquidity int64 = 1000
)

var (
    admin        address
    paused       bool
    reserveA     int64
    reserveB     int64
    totalShares  int64
    totalSwaps   int
    lpShares     = make(map[address]int64)
    balancesA    = make(map[address]int64)
    balancesB    = make(map[address]int64)
)
```
Include clean `DepositTokenA(cur realm)` (taking real `ugnot` via `unsafe.OriginSend()` if Token A is `GNOT`, or internal test/admin mintable accounting for Token B / demo pairs when standalone) OR internal vault accounting (`FaucetDemoBalances` for easy non-tech testing alongside real `ugnot` funding where appropriate). Mention clearly in your user summary whether pool legs settle native `ugnot` or internal realm balances in the v1 MVP!

## 2. Constant-Product Formula (`x * y = k`) & Integer Square Root
Use pure integer math (protocol-favoring rounding down on output):
```go
func isqrt(n int64) int64 {
    if n <= 0 {
        return 0
    }
    x := n
    y := (x + 1) / 2
    for y < x {
        x = y
        y = (x + n/x) / 2
    }
    return x
}

func QuoteSwap(amountIn, resIn, resOut int64) int64 {
    if amountIn <= 0 || resIn <= 0 || resOut <= 0 {
        return 0
    }
    amountInWithFee := mulDivDown(amountIn, bpsScale-feeBps, 1)
    // denom = resIn * bpsScale + amountInWithFee
    scaledResIn := mulDivDown(resIn, bpsScale, 1)
    denom := scaledResIn + amountInWithFee
    if denom <= 0 {
        panic("invalid pool math")
    }
    return mulDivDown(amountInWithFee, resOut, denom)
}
```
Notice: double check `mulDivDown` overflow safety for `amountInWithFee * resOut` cleanly!

## 3. Core Actions & Guards
- `AddLiquidity(cur realm, amountA, amountB int64) int64`:
  - Check `!paused`, `runtime.AssertOriginCall()`, `amountA > 0 && amountB > 0`.
  - Genesis (`totalShares == 0`): `rawShares := isqrt(amountA * amountB)` (guarded against `int64` overflow), require `rawShares > minLiquidity`, lock `minLiquidity`, mint `shares := rawShares - minLiquidity`.
  - Subsequent: take `min(mulDivDown(amountA, totalShares, reserveA), mulDivDown(amountB, totalShares, reserveB))`, require `shares > 0`.
- `SwapAForB(cur realm, amountAIn, minBOut int64) int64` & `SwapBForA(...)`:
  - Check `!paused`, `runtime.AssertOriginCall()`, `amountIn > 0`, `minOut > 0`.
  - Compute `out := QuoteSwap(amountIn, reserveIn, reserveOut)`.
  - Enforce `if out < minOut || out >= reserveOut { panic("slippage or liquidity exceeded") }`.
  - Update user balances & `reserveA` / `reserveB` atomically (`reserveIn += amountIn`, `reserveOut -= out`).
- `RemoveLiquidity(cur realm, shares, minA, minB int64) (int64, int64)`:
  - Burn LP shares proportional to reserves, enforcing `outA >= minA && outB >= minB`.

## 4. `Render()` Telemetry & Mandatory Tests
- Render a **CSP-safe base64 SVG Pool Status Card** showing Token A Reserve, Token B Reserve, Total LP Shares, Fee (`0.30%`), Total Swaps, and current implied ratio.
- Include clear `[Add Liquidity](?help&__func=AddLiquidity) · [Swap A -> B](?help&__func=SwapAForB) · [Swap B -> A](?help&__func=SwapBForA)` action links.
- Unit tests MUST verify: `AddLiquidity` + `SwapAForB` + `RemoveLiquidity` invariants (`reserveA * reserveB` never decreases after fee) AND adversarial `revive()` panic tests for slippage violation & zero amounts.

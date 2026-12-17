---
id: defi-security-invariants
title: DeFi Security Invariants & Math Guardrails
version: 1.0.0
layer: auto
priority: 91
chains: onyx-1, gno-0.9
axis: security
tags: defi, security, audit, math, slippage, rounding, pause, oracle
requires: interrealm-security
excludes: 
summary: Overflow-safe integer math, protocol-favoring rounding, minimum liquidity locks, slippage bounds, oracle staleness checks, and circuit breakers.
triggers: dex, swap, amm, stablecoin, collateral, lending, defi, slippage, liquidity, oracle, mint, burn, audit, invariant, rounding, overflow, 디파이, 스왑, 스테이블코인
---
# DeFi Security Invariants & Math Guardrails (Onyx / Gno 0.9)

Apply these industry-standard defensive rules (modeled after OpenZeppelin & Trail of Bits audit invariants) whenever a realm handles swaps, pools, collateral, minting/burning, or financial accounting.

## 1. Integer Fixed-Point Math & Overflow Guards
GnoVM DeFi realms use deterministic `int64` arithmetic (no floating-point `float64` accounting for balances!).
- Always check positive inputs up front: `if amount <= 0 { panic("amount must be positive") }`.
- Prevent silent `int64` multiplication overflow using division pre-checks before `a * b`:
  ```go
  const maxInt64 = int64(9223372036854775807)

  func mulDivDown(a, b, denom int64) int64 {
      if a < 0 || b < 0 || denom <= 0 {
          panic("invalid math inputs")
      }
      if a == 0 || b == 0 {
          return 0
      }
      if a > maxInt64/b {
          panic("integer multiplication overflow")
      }
      return (a * b) / denom
  }

  func mulDivUp(a, b, denom int64) int64 {
      res := mulDivDown(a, b, denom)
      if a > 0 && b > 0 && ((a*b)%denom) > 0 {
          return res + 1
      }
      return res
  }
  ```
- **Protocol-Favoring Rounding Invariant:**
  - Round **DOWN** (`mulDivDown`) when computing user payouts (`amountOut`, LP shares minted, collateral withdrawable).
  - Round **UP** (`mulDivUp`) when computing required user inputs (`debtRequired`, collateral needed, repayment amounts).

## 2. First-Depositor Share Inflation Defense
Never divide liquidity shares blindly without locking minimal initial shares on genesis liquidity:
- On first pool deposit (`totalShares == 0`), lock a constant `const minLiquidity int64 = 1000` (mint `shares - minLiquidity` to the first LP, keeping `1000` permanently locked) so an attacker cannot donate 1 wei/ugnot and manipulate share price.

## 3. Slippage, Minimum Output & Oracle Staleness
- **Swap / Withdraw Slippage:** Every swap or proportional withdrawal function MUST accept `minAmountOut int64` (and panic `"slippage limit exceeded"` if `out < minAmountOut`).
- **Oracle Freshness & Bounds:** Reference prices (e.g., `priceMicroUSDPerGNOT`) MUST record `lastOracleHeight := runtime.ChainHeight()` and reject stale updates (`if runtime.ChainHeight()-lastOracleHeight > maxStaleBlocks { panic("oracle price is stale") }`) as well as non-positive prices.

## 4. Circuit Breaker (`Pause` / `Unpause`) & Checks-Effects-Interactions
- Include an admin circuit breaker `paused bool` checked at the top of state-mutating financial entry points (leaving `BurnStable` or emergency unwind safe when appropriate, or guarding all deposits/swaps cleanly).
- Always finish ALL balance/debt state mutations BEFORE calling `banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(...)`.

## 5. Mandatory Adversarial `*_test.gno` Invariants
Include `revive(...)` tests proving:
1. Zero or negative amounts panic cleanly.
2. Slippage violation (`minAmountOut` higher than quote) panics cleanly.
3. Under-collateralized mint / withdraw or stale oracle height panics cleanly.
4. Unauthorized admin / oracle updates panic cleanly.

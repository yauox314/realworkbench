---
id: stablecoin-vault
title: Over-Collateralized Stablecoin & CDP Vault
version: 1.0.0
layer: auto
priority: 89
chains: onyx-1, gno-0.9
axis: domain
tags: stablecoin, peg, usd, collateral, cdp, mint, burn, lending
requires: tokens-and-banker, defi-security-invariants, interrealm-security
excludes: social-apps-and-commerce, governance-and-daos, dex-amm
summary: Over-collateralized ugnot CDP vault issuing USD-pegged stablecoins with CR guards, staleness-checked oracle, and liquidation.
triggers: stablecoin, stable coin, peg, usd, usdc, usdt, dai, collateral, cdp, mint, burn, liquidate, liquidation, oracle, lending, borrow, 스테이블코인, 담보, 청산
---
# Over-Collateralized Stablecoin & CDP Vault (Gno 0.9 / Onyx MVP)

When a user asks to create a stablecoin, USD-pegged coin, or collateralized borrowing vault, design a **clean, self-contained Over-Collateralized CDP (Collateralized Debt Position) Stablecoin realm** backed by real `ugnot` collateral.

## 1. Units, Ratio & Collateral Accounting
Avoid decimals with clean fixed-point integer units:
- Collateral in `ugnot` (`1 GNOT = 1,000,000 ugnot`).
- Stablecoin in micro-USD units (`1.00 USD = 1,000,000 uUSD`, symbol configurable e.g. `"GUSD"`).
- Reference price stored as `priceMicroUSDPerGNOT int64` (e.g., `1_000_000` = \$1.00/GNOT), updated via admin oracle with `lastOracleHeight int64` and `maxStaleBlocks int64` (default `50000`).
- Minimum Collateralization Ratio: `minRatioBps int64 = 15000` (`150%` over-collateralized), Liquidation Ratio: `liqRatioBps int64 = 12000` (`120%`).

Formula for collateral value in micro-USD:
```go
// collateralUgnot * priceMicroUSDPerGNOT / 1_000_000
func collateralValueMicroUSD(ugnotAmt int64) int64 {
    return mulDivDown(ugnotAmt, priceMicroUSDPerGNOT, 1_000_000)
}

func isHealthy(collateralUgnot, debtMicroUSD int64, ratioBps int64) bool {
    if debtMicroUSD <= 0 {
        return true
    }
    colVal := collateralValueMicroUSD(collateralUgnot)
    // Require colVal * 10000 >= debtMicroUSD * ratioBps
    required := mulDivUp(debtMicroUSD, ratioBps, 10000)
    return colVal >= required
}
```

## 2. Core Vault Lifecycle Functions
- `DepositCollateral(cur realm)`:
  - Check `!paused`, `runtime.AssertOriginCall()`, `cur.Previous().IsUserCall()`.
  - Inspect `unsafe.OriginSend().AmountOf("ugnot") > 0` and credit `vaults[caller].CollateralUgnot`.
- `MintStable(cur realm, amountMicroUSD int64)`:
  - Check `!paused`, oracle freshness (`runtime.ChainHeight()-lastOracleHeight <= maxStaleBlocks`), and `amountMicroUSD > 0`.
  - Verify `isHealthy(v.CollateralUgnot, v.DebtMicroUSD + amountMicroUSD, minRatioBps)` BEFORE mutating debt & minting stablecoin balance to `caller`.
- `BurnStable(cur realm, amountMicroUSD int64)` & `TransferStable(cur realm, to address, amountMicroUSD int64)`:
  - Standard balance checks, atomic debt reduction (`v.DebtMicroUSD -= amount`), keeping `BurnStable` functional even when paused so users can always repay debt!
- `WithdrawCollateral(cur realm, ugnotAmount int64)`:
  - Check `!paused`, require `v.CollateralUgnot >= ugnotAmount`, verify `isHealthy(v.CollateralUgnot - ugnotAmount, v.DebtMicroUSD, minRatioBps)`, deduct `v.CollateralUgnot` BEFORE sending `ugnot` via `banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(cur.Address(), caller, ...)`.
- `Liquidate(cur realm, borrower address)`:
  - Allow third-party liquidators to repay `debt` when `!isHealthy(v.CollateralUgnot, v.DebtMicroUSD, liqRatioBps)` and seize collateral proportionally.
- `SetOraclePrice(cur realm, newPriceMicroUSD int64)` & `SetPaused(cur realm, state bool)`:
  - Strictly `caller == admin` (`runtime.AssertOriginCall()`), positive price guard, updates `lastOracleHeight = runtime.ChainHeight()`.

## 3. `Render()` Dashboard & Mandatory Tests
- Render a **CSP-safe base64 SVG Vault Health Banner** showing Total Backing (`GNOT`), Total Stablecoin Supply (`uUSD`), Current Oracle Price, Min Ratio (`150%`), and System Status (`ACTIVE` / `PAUSED`).
- Remember in `*_test.gno` to use BOTH `testing.SetOriginSend(...)` for `DepositCollateral` AND `testing.IssueCoins(cur.Address(), ...)` before testing `WithdrawCollateral`, plus `revive()` panic tests for under-collateralized minting, stale oracle (`testing.SkipHeights`), and unauthorized `SetOraclePrice`.

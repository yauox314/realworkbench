# RealmWorkbench Dynamic Skill Engine (v2)

This directory powers the **4-Axis Dynamic Skill Engine** (`studio/src/lib/agent/skillEngine.ts`), modeled after `agentskills.io` Progressive Disclosure, OpenZeppelin Skills, and Trail of Bits security invariants.

## 1. Skill Frontmatter Schema

Every `.md` file in `studio/skills/` (except `README.md`) declares structured metadata:

```markdown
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
triggers: dex, swap, amm, liquidity, pool, exchange, trading
---
```

### Field Reference
- `axis`: `lifecycle | domain | primitive | security | reference`
- `layer`:
  - `always`: Always active (`core-guardrails`, `product-architect`).
  - `auto`: Activated on demand when `tags` / `triggers` match user intent or pulled in via `requires`.
  - `on-demand`: Listed in the compact Tier-1 Discovery Catalog Index (`golden-examples`) and fetched via `load_gno_skill` or `load_skill_bundle`.
- `tags`: Canonical topic tags used for tag-based routing and `load_skill_bundle(tags: [...])`.
- `requires`: Transitive skill IDs automatically bundled alongside this skill (e.g., `dex-amm` automatically pulls `tokens-and-banker`, `defi-security-invariants`, and `interrealm-security`).
- `excludes`: Incompatible domain skill IDs suppressed once this domain is selected (prevents context pollution and saves tokens).
- `chains`: `all` or comma-separated chain/version tags matched against the live probed `ChainProfile`.

## 2. Three-Tier Progressive Disclosure
1. **Tier 1 (Discovery Catalog):** Minimal token footprint listing available unloaded skills grouped by `axis` with `[tags]`.
2. **Tier 2 (Auto-Activation + Dependency Graph):** Only the matched domain + required primitives/security skills are injected (up to 4 skills / 18k chars).
3. **Tier 3 (On-Demand / Hot-Reload):** `load_skill_bundle` or `load_gno_skill` fetches deep reference examples or remote overrides from `SKILL_REGISTRY_URL` without redeploying Studio.

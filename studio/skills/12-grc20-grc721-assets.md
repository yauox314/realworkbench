---
id: grc20-grc721-assets
title: GRC20 Fungible Tokens & GRC721 NFTs
version: 1.0.0
layer: auto
priority: 86
chains: onyx-1, gno-0.9
axis: domain
tags: grc20, grc721, token, nft, fungible, collectible, mint, allowance
requires: interrealm-security
excludes: dex-amm, stablecoin-vault
summary: Self-contained GRC20 fungible token and GRC721 NFT collection patterns with supply caps, allowances, and SVG previews.
triggers: grc20, grc721, erc20, erc721, nft, collectible, fungible, mint, allowance, supply, cap, badge, art, 토큰 발행, 엔에프티
---
# GRC20 Fungible Tokens & GRC721 NFT Collections (Onyx / Gno 0.9)

When a user asks to launch a custom token, loyalty coin, or NFT collection/membership pass, build a clean **self-contained GRC20 or GRC721 realm** compliant with Gno 0.9 rules. (If the user asks to register/connect with `gno.land/r/nt/grc20reg`, call `inspect_onyx_realm` on it first to verify exact live signatures.)

## 1. Self-Contained GRC20 Fungible Token Pattern
- Store metadata (`name`, `symbol`, `decimals`, `maxSupply`, `totalSupply`, `admin`), ordered `holders []address` list, `balances map[address]int64`, and nested `allowances map[string]int64` (composite key `owner.String() + ":" + spender.String()`).
- Enforce invariants on every state transition:
  - `Transfer(cur realm, to address, amount int64)`: check `amount > 0`, `to != address("")`, `balances[caller] >= amount`, update `balances` atomically.
  - `Approve(cur realm, spender address, amount int64)`: check `spender != address("")`, `amount >= 0`.
  - `TransferFrom(cur realm, from, to address, amount int64)`: check both `allowances[from:caller] >= amount` AND `balances[from] >= amount`; deduct both BEFORE crediting `to`.
  - `Mint(cur realm, to address, amount int64)`: admin-only (`runtime.AssertOriginCall()`), enforce `maxSupply == 0 || totalSupply + amount <= maxSupply`.
  - `Burn(cur realm, amount int64)`: caller burns own balance cleanly (`totalSupply -= amount`).

## 2. Self-Contained GRC721 NFT / Pass Pattern
- Store `NFT { ID int; Owner address; Approved address; Name string; Trait string; MintedHeight int64 }` in ordered slice + lookup map, plus `ownerBalance map[address]int`.
- Core actions:
  - `Mint(cur realm, to address, name, trait string) int`: validate `to != address("")`, `len(name) > 0`, enforce `maxSupply` if configured, assign sequential `ID`.
  - `Approve(cur realm, spender address, tokenID int)`: only `owner == caller`.
  - `TransferFrom(cur realm, from, to address, tokenID int)`: require `caller == token.Owner || caller == token.Approved`; clear `token.Approved = address("")` atomically upon transfer.
- `Render()`: Display an SVG collection header badge + **CSP-safe SVG preview cards** for latest minted NFTs alongside `[Mint NFT](?help&__func=Mint)` and `:token/<id>` subpath inspection!

## 3. Required Tests in `*_test.gno`
- Verify `Transfer` / `Approve` / `TransferFrom` (or `Mint` + `TransferFrom` + approval clearing on transfer for GRC721).
- Adversarial `revive()` tests proving: exceeding `maxSupply`, transferring more than balance/allowance, and unauthorized `Mint` all panic cleanly.

---
id: interrealm-security
title: Interrealm Security & Testing Patterns
version: 2.0.0
layer: auto
priority: 90
chains: onyx-1, gno-0.9
axis: security
tags: security, auth, crossing, access-control, audit
requires: 
excludes: 
summary: Crossing provenance, AssertOriginCall boundaries, deterministic storage, and adversarial revive() tests.
triggers: security, auth, admin, owner, role, permission, vault, escrow, dao, governance, withdraw, transfer, multisig, audit, attack, panic, crossing, access, 보안, 권한, 관리자, 검증
---
# Interrealm Security & Testing Patterns (Gno 0.9 / Onyx)

## 1. Crossing Functions & Caller Provenance
- Exported functions in a realm (`r/`) that mutate state or authenticate callers MUST accept `cur realm` as their first parameter:
  ```go
  func UpdateProfile(cur realm, bio string) {
      runtime.AssertOriginCall()
      caller := cur.Previous().Address()
      // Validate inputs before mutating state
  }
  ```
- **When to call `runtime.AssertOriginCall()`:** Call it on user-facing governance, admin, withdrawal, and direct ownership actions so an untrusted intermediary realm cannot spoof a user's intent via a cross-realm call.
- **When NOT to call `runtime.AssertOriginCall()`:** Omit it on functions intentionally designed for cross-realm composability (e.g., another realm calling `HasActivePass(user)` or `TransferFrom(cur realm, ...)`), and instead authenticate `cur.Previous()` cleanly.

## 2. Deterministic Storage & Overflow Safety
- Store ordered IDs or keys in a slice (`[]string` or `[]int`) alongside a lookup `map[string]T` (or `gno.land/p/nt/avl`), and always iterate the ordered slice when building `Render()` output or JSON snapshots.
- Validate all numeric inputs (`amount > 0`, `duration > 0`, bounded string lengths) and check `int64` arithmetic against overflow before multiplying or adding balances/heights.
- Never silently ignore errors or leave partial state mutations before a `panic`. Validate everything up front, update state atomically BEFORE external calls or coin transfers, and guard against empty slices or zero totals.

## 3. Unit & Adversarial Testing in `*_test.gno`
- For pure package (`p/`) tests: `func TestValidation(t *testing.T)`.
- For realm crossing tests: accept `cur realm` in the test signature, set the simulated caller via `testing.SetRealm(testing.NewUserRealm(addr))`, and pass `cross(cur)` to crossing functions:
  ```go
  func TestUnauthorizedUpdatePanics(cur realm, t *testing.T) {
      owner := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
      attacker := address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")

      testing.SetRealm(testing.NewUserRealm(owner))
      CreateItem(cross(cur), "hello")

      testing.SetRealm(testing.NewUserRealm(attacker))
      abort := revive(func() {
          DeleteItem(cross(cur), 1)
      })
      if abort == nil {
          t.Fatal("expected unauthorized call to panic")
      }
  }
  ```
- Always include at least:
  1. Happy-path state + `Render()` verification test.
  2. Adversarial test (`revive(...)`) confirming unauthorized caller, invalid input, or insufficient balance panics cleanly without corrupting state.

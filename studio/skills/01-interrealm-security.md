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
- Validate all numeric inputs (`amount > 0`, `duration > 0`, bounded string lengths) and check `int64` arithmetic before multiplying or adding balances/heights.
- Never silently ignore errors or leave partial state mutations before a `panic`. Validate everything up front, then update state atomically.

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

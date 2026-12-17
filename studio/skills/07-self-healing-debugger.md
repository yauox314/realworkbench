---
id: self-healing-debugger
title: Gno 0.9 Self-Healing Compiler & Test Debugger
version: 1.0.0
layer: auto
priority: 92
chains: onyx-1, gno-0.9
axis: lifecycle
tags: debug, fix, compiler, test, repair
requires: 
excludes: 
summary: Precision error-to-fix table for common GnoVM compiler, unit test, banker, and deployment errors.
triggers: error, fix, bug, fail, failing, panic, broken, debug, compile, test, repair, inert, update, modify, change, add, 오류, 수정, 디버그, 테스트
---
# Self-Healing Compiler & Test Debugger (Onyx / Gno 0.9)

When `verify_gno_package` returns a failure or the user asks to fix/modify existing code, match the symptom directly against this fix table:

| Error / Failure Pattern | Root Cause | Exact Fix |
| :--- | :--- | :--- |
| `package std is not in std` / `std.PrevRealm` / `std.GetBanker` | Deprecated pre-Onyx `std` package | Replace with `"chain/runtime"` (`cur.Previous().Address()`, `runtime.AssertOriginCall()`, `runtime.ChainHeight()`) and `"chain/banker"` |
| `undefined: runtime.CurrentRealm` | Removed helper in Gno 0.9 | Thread `cur realm` as 1st param of crossing/init functions and use `cur.Address()` or `cur.PkgPath()` |
| `undefined: banker.OriginSend` / `NewBanker` arg count | Wrong banker API | Import `"chain/runtime/unsafe"` for `unsafe.OriginSend()` (paired with `AssertOriginCall` + `IsUserCall`), and use 2 args: `banker.NewBanker(banker.BankerTypeRealmSend, cur)` |
| `cannot use ... (type address) as string` (or vice versa) | `address` is distinct from `string` | Store `address`, call `addr.String()` when formatting, and convert string literals with `address("g1...")` |
| `insufficient balance` during `SendCoins` in unit test | `testing.SetOriginSend` alone does not credit realm bank balance | Fund the realm address explicitly in `*_test.gno`: `testing.IssueCoins(cur.Address(), chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})` |
| Missing `cur realm` / `cross(cur)` mismatch in `_test.gno` | Crossing realm functions require `cross(cur)` from realm tests | Change test signature to `func TestX(cur realm, t *testing.T)` and pass `cross(cur)` to crossing calls |
| `import "fmt"` / `"os"` / `"net/http"` not found | Standard Go I/O packages are blocked in GnoVM | Replace `fmt` with `"strconv"` + `"strings"` (`strings.Builder`) |
| `vm.InvalidPkgPathError` on deployment | Leaf starts with `gno` OR `MemPackage.Files` unsorted | Rename leaf so it does NOT start with `gno`; keep clean filenames (`gnomod.toml`, `*.gno`) |
| `status=inert` on Onyx explorer | Missing or broken package manifest / dependency mismatch | Ensure `gnomod.toml` declares valid `module = "gno.land/..."` + `gno = "0.9"` and all imports exist on Onyx |

## Self-Healing Loop Discipline
1. Read the full `stderr` / `stdout` from `verify_gno_package` carefully.
2. Fix ALL reported syntax, type, import, and assertion issues in one clean pass rather than patching one line at a time.
3. Re-run `verify_gno_package` until `passed: true` AND `staticIssues` has zero errors.

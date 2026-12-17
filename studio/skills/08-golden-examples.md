---
id: golden-examples
title: Verified Onyx 2026 Golden Reference Realms
version: 2.0.0
layer: on-demand
priority: 70
chains: onyx-1, gno-0.9
axis: reference
tags: examples, reference, templates, starter
requires: 
excludes: 
summary: Complete compilable Gno 0.9 reference realms (Guestbook, Vault, Voting) with verified tests.
triggers: example, template, starter, sample, reference, boilerplate, 예시, 템플릿
---
# Golden Verified Onyx 2026 Examples

## Example 1: Self-Contained Guestbook Realm (`gnomod.toml` + `guestbook.gno` + `guestbook_test.gno`)

### `gnomod.toml`
```toml
module = "gno.land/r/demo/signed_guestbook"
gno = "0.9"
```

### `guestbook.gno`
```go
package signed_guestbook

import (
	"chain/runtime"
	"strconv"
	"strings"
)

type Note struct {
	ID     int
	Author address
	Body   string
	Height int64
}

var notes []Note

func PostNote(cur realm, body string) int {
	runtime.AssertOriginCall()
	caller := cur.Previous().Address()

	clean := strings.TrimSpace(body)
	if len(clean) < 2 || len(clean) > 200 {
		panic("note length must be 2..200 chars")
	}

	id := len(notes) + 1
	notes = append(notes, Note{
		ID:     id,
		Author: caller,
		Body:   clean,
		Height: runtime.ChainHeight(),
	})
	return id
}

func Render(_ string) string {
	var sb strings.Builder
	sb.WriteString("# Signed Guestbook\n\n")
	sb.WriteString("Entries: **" + strconv.Itoa(len(notes)) + "** · [Post Note](?help&__func=PostNote)\n\n")
	if len(notes) == 0 {
		sb.WriteString("_No notes yet._\n")
		return sb.String()
	}
	sb.WriteString("| # | Author | Note | Height |\n| :---: | :--- | :--- | :---: |\n")
	for i := len(notes) - 1; i >= 0; i-- {
		n := notes[i]
		sb.WriteString("| " + strconv.Itoa(n.ID) + " | `" + n.Author.String() + "` | " + strings.ReplaceAll(n.Body, "|", "/") + " | " + strconv.FormatInt(n.Height, 10) + " |\n")
	}
	return sb.String()
}
```

### `guestbook_test.gno`
```go
package signed_guestbook

import (
	"strings"
	"testing"
)

func TestPostNoteAndRender(cur realm, t *testing.T) {
	alice := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	testing.SetRealm(testing.NewUserRealm(alice))

	id := PostNote(cross(cur), "Built on Onyx-1")
	if id != 1 {
		t.Fatalf("expected id 1, got %d", id)
	}
	out := Render("")
	if !strings.Contains(out, "Built on Onyx-1") {
		t.Fatalf("expected note in Render output, got: %s", out)
	}
}
```

---

## Example 2: Time-Locked Vault Pattern (`chain/banker` + `chain/runtime` + `chain/runtime/unsafe`)
Key pattern:
- Track `struct Vault { Owner address; Balance int64; UnlockHeight int64 }` in deterministic slice/map.
- `Deposit(cur realm, lockBlocks int64)` checks `runtime.AssertOriginCall()` and `cur.Previous().IsUserCall()`, validates `lockBlocks >= 0`, reads `unsafe.OriginSend().AmountOf("ugnot") > 0` (from `"chain/runtime/unsafe"`), and sets `UnlockHeight = runtime.ChainHeight() + lockBlocks`.
- `Withdraw(cur realm, amount int64)` checks `runtime.ChainHeight() >= v.UnlockHeight`, deducts balance BEFORE calling `banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(cur.Address(), caller, ...)`.
- Render a CSP-safe base64 SVG progress bar in `Render(path)`.

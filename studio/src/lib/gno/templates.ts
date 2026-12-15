import type { PackageFile } from "./staticCheck";

export interface StarterTemplate {
  slug: string;
  title: string;
  category: string;
  modulePath: string;
  summary: string;
  files: PackageFile[];
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    slug: "guestbook-starter",
    title: "Guestbook Starter",
    category: "Social",
    modulePath: "gno.land/r/demo/signed_guestbook",
    summary: "Signed guestbook realm with crossing caller auth, SVG badge, and gnoweb Render() table.",
    files: [
      {
        name: "gnomod.toml",
        body: `module = "gno.land/r/demo/signed_guestbook"\ngno = "0.9"\n`,
      },
      {
        name: "guestbook.gno",
        body: `package signed_guestbook

import (
	"chain/runtime"
	"encoding/base64"
	"strconv"
	"strings"
)

type Entry struct {
	ID      int
	Author  address
	Message string
	Height  int64
}

var entries []Entry

func Sign(cur realm, message string) int {
	runtime.AssertOriginCall()
	caller := cur.Previous().Address()

	clean := strings.TrimSpace(message)
	if len(clean) < 2 || len(clean) > 200 {
		panic("message must be between 2 and 200 characters")
	}

	id := len(entries) + 1
	entries = append(entries, Entry{
		ID:      id,
		Author:  caller,
		Message: clean,
		Height:  runtime.ChainHeight(),
	})
	return id
}

func EntryCount() int {
	return len(entries)
}

func Render(_ string) string {
	svg := "<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"210\\" height=\\"26\\" viewBox=\\"0 0 210 26\\">" +
		"<rect width=\\"210\\" height=\\"26\\" rx=\\"5\\" fill=\\"#065f46\\"/>" +
		"<text x=\\"105\\" y=\\"17\\" fill=\\"#ecfdf5\\" font-family=\\"monospace\\" font-size=\\"11\\" font-weight=\\"bold\\" text-anchor=\\"middle\\">ONYX GUESTBOOK · " +
		strconv.Itoa(len(entries)) + " SIGNED</text></svg>"
	badge := "![Guestbook Badge](data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(svg)) + ")"

	var sb strings.Builder
	sb.WriteString("# Signed Guestbook\\n\\n")
	sb.WriteString(badge + "\\n\\n")
	sb.WriteString("[+ Sign Guestbook](?help&__func=Sign)\\n\\n")
	if len(entries) == 0 {
		sb.WriteString("_No entries yet._\\n")
		return sb.String()
	}
	sb.WriteString("| # | Author | Message | Block |\\n| :---: | :--- | :--- | :---: |\\n")
	for i := len(entries) - 1; i >= 0; i-- {
		e := entries[i]
		sb.WriteString("| " + strconv.Itoa(e.ID) + " | \`" + e.Author.String() + "\` | " + strings.ReplaceAll(e.Message, "|", "/") + " | " + strconv.FormatInt(e.Height, 10) + " |\\n")
	}
	return sb.String()
}
`,
      },
      {
        name: "guestbook_test.gno",
        body: `package signed_guestbook

import (
	"strings"
	"testing"
)

func TestSignAndRender(cur realm, t *testing.T) {
	alice := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	testing.SetRealm(testing.NewUserRealm(alice))

	id := Sign(cross(cur), "Verified via RealmWorkbench")
	if id != 1 || EntryCount() != 1 {
		t.Fatalf("expected id=1 and count=1, got id=%d count=%d", id, EntryCount())
	}

	out := Render("")
	if !strings.Contains(out, "Verified via RealmWorkbench") {
		t.Fatalf("expected message in Render output, got: %s", out)
	}
}
`,
      },
    ],
  },
  {
    slug: "vault-guard",
    title: "Time-Locked Vault Guard",
    category: "DeFi",
    modulePath: "gno.land/r/demo/vault_guard",
    summary: "Deterministic ugnot custody vault using chain/banker, cooldown heights, and checks-effects-interactions.",
    files: [
      {
        name: "gnomod.toml",
        body: `module = "gno.land/r/demo/vault_guard"\ngno = "0.9"\n`,
      },
      {
        name: "vault.gno",
        body: `package vault_guard

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strconv"
	"strings"
)

type Vault struct {
	Balance      int64
	UnlockHeight int64
}

var (
	vaultOrder []address
	vaults     map[address]*Vault
)

func init() {
	vaults = make(map[address]*Vault)
}

func Deposit(cur realm, lockBlocks int64) int64 {
	runtime.AssertOriginCall()
	if !cur.Previous().IsUserCall() {
		panic("direct user call required")
	}
	if lockBlocks < 0 || lockBlocks > 1_000_000 {
		panic("lockBlocks out of bounds")
	}

	ugnot := unsafe.OriginSend().AmountOf("ugnot")
	if ugnot <= 0 {
		panic("must attach positive ugnot")
	}

	caller := cur.Previous().Address()
	v, ok := vaults[caller]
	if !ok {
		v = &Vault{}
		vaults[caller] = v
		vaultOrder = append(vaultOrder, caller)
	}
	v.Balance += ugnot
	unlock := runtime.ChainHeight() + lockBlocks
	if unlock > v.UnlockHeight {
		v.UnlockHeight = unlock
	}
	return v.Balance
}

func Withdraw(cur realm, amount int64) {
	runtime.AssertOriginCall()
	if amount <= 0 {
		panic("amount must be positive")
	}

	caller := cur.Previous().Address()
	v, ok := vaults[caller]
	if !ok || v.Balance < amount {
		panic("insufficient vault balance")
	}
	if runtime.ChainHeight() < v.UnlockHeight {
		panic("vault is still time-locked")
	}

	v.Balance -= amount
	realmAddr := cur.Address()
	b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	b.SendCoins(realmAddr, caller, chain.Coins{{Denom: "ugnot", Amount: amount}})
}

func BalanceOf(owner address) int64 {
	v, ok := vaults[owner]
	if !ok {
		return 0
	}
	return v.Balance
}

func Render(_ string) string {
	var sb strings.Builder
	sb.WriteString("# Time-Locked Vault Guard\\n\\n")
	sb.WriteString("Active vaults: **" + strconv.Itoa(len(vaultOrder)) + "** · [Deposit](?help&__func=Deposit) · [Withdraw](?help&__func=Withdraw)\\n\\n")
	if len(vaultOrder) == 0 {
		sb.WriteString("_No vaults funded yet._\\n")
		return sb.String()
	}
	sb.WriteString("| Owner | Balance (ugnot) | Unlock Height |\\n| :--- | ---: | ---: |\\n")
	for _, owner := range vaultOrder {
		v := vaults[owner]
		sb.WriteString("| \`" + owner.String() + "\` | " + strconv.FormatInt(v.Balance, 10) + " | " + strconv.FormatInt(v.UnlockHeight, 10) + " |\\n")
	}
	return sb.String()
}
`,
      },
      {
        name: "vault_test.gno",
        body: `package vault_guard

import (
	"chain"
	"testing"
)

func TestDepositAndBalance(cur realm, t *testing.T) {
	alice := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	testing.SetRealm(testing.NewUserRealm(alice))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 500_000}})
	defer testing.SetOriginSend(nil)

	bal := Deposit(cross(cur), 10)
	if bal != 500_000 || BalanceOf(alice) != 500_000 {
		t.Fatalf("unexpected balance: %d", bal)
	}
}
`,
      },
    ],
  },
  {
    slug: "voting-board",
    title: "Proposal Voting Board",
    category: "Governance",
    modulePath: "gno.land/r/demo/voting_board",
    summary: "On-chain proposal voting realm with duplicate vote prevention and CSP-safe SVG charts.",
    files: [
      {
        name: "gnomod.toml",
        body: `module = "gno.land/r/demo/voting_board"\ngno = "0.9"\n`,
      },
      {
        name: "voting.gno",
        body: `package voting_board

import (
	"chain/runtime"
	"encoding/base64"
	"strconv"
	"strings"
)

type Proposal struct {
	ID      int
	Title   string
	Author  address
	Yes     int
	No      int
}

var (
	proposals []Proposal
	voted     map[string]bool
)

func init() {
	voted = make(map[string]bool)
}

func CreateProposal(cur realm, title string) int {
	runtime.AssertOriginCall()
	clean := strings.TrimSpace(title)
	if len(clean) < 4 || len(clean) > 120 {
		panic("title must be 4..120 chars")
	}
	id := len(proposals) + 1
	proposals = append(proposals, Proposal{
		ID:     id,
		Title:  clean,
		Author: cur.Previous().Address(),
	})
	return id
}

func Vote(cur realm, proposalID int, support bool) {
	runtime.AssertOriginCall()
	if proposalID < 1 || proposalID > len(proposals) {
		panic("proposal not found")
	}
	voter := cur.Previous().Address()
	key := strconv.Itoa(proposalID) + ":" + voter.String()
	if voted[key] {
		panic("already voted on this proposal")
	}
	voted[key] = true
	if support {
		proposals[proposalID-1].Yes++
	} else {
		proposals[proposalID-1].No++
	}
}

func renderBarSVG(yes, no int) string {
	total := yes + no
	yesW := 0
	if total > 0 {
		yesW = (yes * 160) / total
	}
	svg := "<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"160\\" height=\\"14\\" viewBox=\\"0 0 160 14\\">" +
		"<rect width=\\"160\\" height=\\"14\\" rx=\\"4\\" fill=\\"#dc2626\\"/>" +
		"<rect width=\\"" + strconv.Itoa(yesW) + "\\" height=\\"14\\" rx=\\"4\\" fill=\\"#10b981\\"/></svg>"
	return "![Votes](data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(svg)) + ")"
}

func Render(_ string) string {
	var sb strings.Builder
	sb.WriteString("# Proposal Voting Board\\n\\n")
	sb.WriteString("[+ New Proposal](?help&__func=CreateProposal) · [Cast Vote](?help&__func=Vote)\\n\\n")
	if len(proposals) == 0 {
		sb.WriteString("_No proposals yet._\\n")
		return sb.String()
	}
	sb.WriteString("| ID | Proposal | Yes | No | Split |\\n| :---: | :--- | :---: | :---: | :--- |\\n")
	for _, p := range proposals {
		sb.WriteString("| " + strconv.Itoa(p.ID) + " | " + p.Title + " | " + strconv.Itoa(p.Yes) + " | " + strconv.Itoa(p.No) + " | " + renderBarSVG(p.Yes, p.No) + " |\\n")
	}
	return sb.String()
}
`,
      },
      {
        name: "voting_test.gno",
        body: `package voting_board

import (
	"strings"
	"testing"
)

func TestCreateAndVote(cur realm, t *testing.T) {
	alice := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	testing.SetRealm(testing.NewUserRealm(alice))

	id := CreateProposal(cross(cur), "Adopt RealmWorkbench Blueprint Standard")
	Vote(cross(cur), id, true)

	out := Render("")
	if !strings.Contains(out, "Adopt RealmWorkbench Blueprint Standard") {
		t.Fatalf("unexpected render output: %s", out)
	}
}
`,
      },
    ],
  },
];

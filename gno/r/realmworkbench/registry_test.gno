package registry

import (
	"strings"
	"testing"

	"gno.land/p/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/blueprint"
)

const (
	aliceAddr = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	bobAddr   = address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")
)

func TestSeededCatalogAndRender(t *testing.T) {
	if BlueprintCount() < 3 {
		t.Fatalf("expected at least 3 seeded blueprints, got %d", BlueprintCount())
	}

	home := Render("")
	if !strings.Contains(home, "RealmWorkbench") {
		t.Fatal("expected home render to include RealmWorkbench title")
	}
	if !strings.Contains(home, "data:image/svg+xml;base64,") {
		t.Fatal("expected home render to include CSP-safe SVG telemetry")
	}

	detail := Render("blueprint/guestbook-starter")
	if !strings.Contains(detail, "Guestbook Starter") {
		t.Fatalf("expected blueprint detail render, got: %s", detail)
	}
}

func TestRegisterBlueprintAndRecordDeployment(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(aliceAddr))

	RegisterBlueprint(
		cross(cur),
		"escrow-rail",
		"Milestone Escrow Rail",
		"Payments",
		"Two-party milestone escrow realm with deterministic refund rules.",
		"gno.land/r/alice/escrow_rail",
		"gno-test-7-of-7",
	)

	bp, ok := GetBlueprint("escrow-rail")
	if !ok {
		t.Fatal("expected registered blueprint to exist")
	}
	if bp.Author != aliceAddr {
		t.Fatalf("expected author %s, got %s", aliceAddr, bp.Author)
	}

	id := RecordDeployment(
		cross(cur),
		"escrow-rail",
		"gno.land/r/alice/my_escrow",
		"0x123456abcdef",
		blueprint.StatusVerified,
		7,
		7,
	)
	if id < 1 {
		t.Fatalf("expected positive receipt ID, got %d", id)
	}

	rc, ok := GetReceipt(id)
	if !ok || rc.Status != blueprint.StatusVerified {
		t.Fatalf("unexpected receipt: %+v, ok=%v", rc, ok)
	}

	jsonOut := StatsJSON()
	if !strings.Contains(jsonOut, `"escrow-rail"`) || !strings.Contains(jsonOut, `"verifiedReceipts":1`) {
		t.Fatalf("unexpected StatsJSON output: %s", jsonOut)
	}

	receiptPage := Render("receipt/1")
	if !strings.Contains(receiptPage, "Deployment Receipt #1") {
		t.Fatalf("unexpected receipt render: %s", receiptPage)
	}
}

func TestUpdateReceiptAuthorization(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bobAddr))

	id := RecordDeployment(
		cross(cur),
		"guestbook-starter",
		"gno.land/r/bob/team_guestbook",
		"0xabcdef",
		blueprint.StatusPending,
		4,
		4,
	)

	// Bob (original deployer) can update status to verified.
	UpdateReceiptStatus(cross(cur), id, blueprint.StatusVerified)
	rc, _ := GetReceipt(id)
	if rc.Status != blueprint.StatusVerified {
		t.Fatalf("expected verified status, got %s", rc.Status)
	}

	// Non-deployer/non-admin third party must panic.
	charlieAddr := address("g1w3jhxap08qu9f23h7z6y5d4v3k8r7n9p2q5t8v")
	testing.SetRealm(testing.NewUserRealm(charlieAddr))

	abort := revive(func() {
		UpdateReceiptStatus(cross(cur), id, blueprint.StatusFailed)
	})
	if abort == nil {
		t.Fatal("expected unauthorized UpdateReceiptStatus call to panic")
	}
}

func TestRejectGnoPrefixedBlueprint(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(aliceAddr))

	abort := revive(func() {
		RegisterBlueprint(
			cross(cur),
			"gno-bad-prefix",
			"Bad Prefix",
			"Tools",
			"Should be rejected because hackathon forbids gno-prefixed names.",
			"gno.land/r/alice/bad_pkg",
			"ref",
		)
	})
	if abort == nil {
		t.Fatal("expected gno-prefixed slug to panic")
	}
}

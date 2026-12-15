package blueprint

import (
	"strings"
	"testing"
)

const testAddr = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")

func TestValidateSlug(t *testing.T) {
	valid := []string{"guestbook-starter", "vault_guard", "dao99"}
	for _, s := range valid {
		if err := ValidateSlug(s); err != nil {
			t.Fatalf("expected valid slug %q, got error: %v", s, err)
		}
	}

	invalid := []string{
		"",
		"ab",
		"gno-studio",
		"GnoVault",
		"-leading-dash",
		"InvalidCase",
		"bad/slash",
	}
	for _, s := range invalid {
		if err := ValidateSlug(s); err == nil {
			t.Fatalf("expected invalid slug %q to fail validation", s)
		}
	}
}

func TestValidatePkgPath(t *testing.T) {
	valid := []string{
		"gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/registry",
		"gno.land/p/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/blueprint",
		"gno.land/r/demo_user/guestbook",
	}
	for _, p := range valid {
		if err := ValidatePkgPath(p); err != nil {
			t.Fatalf("expected valid path %q, got error: %v", p, err)
		}
	}

	invalid := []string{
		"gno.land/r/onlytwo",
		"gno.land/x/bad/prefix",
		"gno.land/r/user/../escape",
		"gno.land/r/user/gnothing",
		"gno.land/r/user/UpperCase",
		"gno.land/r//empty",
	}
	for _, p := range invalid {
		if err := ValidatePkgPath(p); err == nil {
			t.Fatalf("expected invalid path %q to fail validation", p)
		}
	}
}

func TestValidateBlueprintAndReceipt(t *testing.T) {
	bp := Blueprint{
		Slug:        "vault-guard",
		Title:       "Vault Guard",
		Category:    "Security",
		Summary:     "Time-locked vault realm with crossing caller verification.",
		PkgPath:     "gno.land/r/demo/vault_guard",
		Author:      testAddr,
		CreatedAt:   100,
		UsageCount:  1,
		VerifiedRef: "tx-abc",
	}
	if err := ValidateBlueprint(bp); err != nil {
		t.Fatalf("expected valid blueprint, got %v", err)
	}

	bpBad := bp
	bpBad.Author = address("invalid")
	if err := ValidateBlueprint(bpBad); err == nil {
		t.Fatal("expected invalid author address to fail")
	}

	rc := DeploymentReceipt{
		ID:          1,
		Slug:        "vault-guard",
		RealmPath:   "gno.land/r/demo/vault_guard",
		TxHash:      "0xdeadbeef",
		Status:      StatusVerified,
		TestsPassed: 6,
		TestsTotal:  6,
		Deployer:    testAddr,
		BlockHeight: 1234,
	}
	if err := ValidateReceipt(rc); err != nil {
		t.Fatalf("expected valid receipt, got %v", err)
	}

	rcImpossible := rc
	rcImpossible.TestsPassed = 7
	if err := ValidateReceipt(rcImpossible); err == nil {
		t.Fatal("expected passed > total to fail")
	}
}

func TestRenderSVGs(t *testing.T) {
	badge := RenderStatusBadgeSVG(StatusVerified, 5, 5)
	if !strings.HasPrefix(badge, "![VERIFIED 5/5 TESTS](data:image/svg+xml;base64,") {
		t.Fatalf("unexpected badge output: %s", badge)
	}

	banner := RenderStatsSVG(StatsSummary{
		TotalBlueprints:  3,
		TotalReceipts:    4,
		VerifiedReceipts: 3,
		InertReceipts:    1,
	})
	if !strings.HasPrefix(banner, "![RealmWorkbench Telemetry](data:image/svg+xml;base64,") {
		t.Fatalf("unexpected stats banner output: %s", banner)
	}
}

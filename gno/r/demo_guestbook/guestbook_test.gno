package demo_guestbook

import (
	"strings"
	"testing"
)

func TestSignAndRender(cur realm, t *testing.T) {
	alice := address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	testing.SetRealm(testing.NewUserRealm(alice))

	id := Sign(cross(cur), "Hello from RealmWorkbench!")
	if id != 1 || EntryCount() != 1 {
		t.Fatalf("unexpected entry count %d / id %d", EntryCount(), id)
	}

	rendered := Render("")
	if !strings.Contains(rendered, "Hello from RealmWorkbench!") {
		t.Fatalf("expected message in rendered output, got: %s", rendered)
	}
	if !strings.Contains(rendered, "data:image/svg+xml;base64,") {
		t.Fatal("expected SVG verification badge in guestbook render")
	}
}

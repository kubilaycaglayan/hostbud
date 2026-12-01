package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"hostbud/internal/store"
)

// fakeUIState stores values by "<user>/<key>".
type fakeUIState struct{ m map[string]json.RawMessage }

func (f *fakeUIState) UIStateForUser(_ context.Context, user, key string) (json.RawMessage, error) {
	v, ok := f.m[user+"/"+key]
	if !ok {
		return nil, store.ErrNotFound
	}
	return v, nil
}

func (f *fakeUIState) PutUIStateForUser(_ context.Context, user, key string, v json.RawMessage) error {
	if f.m == nil {
		f.m = map[string]json.RawMessage{}
	}
	f.m[user+"/"+key] = v
	return nil
}

func TestUIStateRoundTripPerAccount(t *testing.T) {
	e := newEnv(t)
	if rec := e.do(t, http.MethodGet, "/api/ui-state/layout", "", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("before the first PUT: %d", rec.Code)
	}
	if rec := e.do(t, http.MethodPut, "/api/ui-state/layout", `{"version":1,"tabs":[]}`, nil); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT: %d %s", rec.Code, rec.Body)
	}
	rec := e.do(t, http.MethodGet, "/api/ui-state/layout", "", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != `{"version":1,"tabs":[]}` ||
		rec.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("GET: %d %q %s", rec.Code, rec.Body, rec.Header())
	}
	if _, ok := e.ui.m["u1/layout"]; !ok {
		t.Fatalf("stored under %v, want the signed-in account u1", e.ui.m)
	}
	treeV2 := `{"version":2,"projects":["project-a"],"sessions":{"__other__":["shell"]},"pinned":["project-a"],"hidden":{"projects":[],"sessions":[]},"collapsed":["__other__"],"expanded":[],"showHidden":false}`
	if rec := e.do(t, http.MethodPut, "/api/ui-state/tree", treeV2, map[string]string{"X-Hostbud-Tree-Replace": "1"}); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT tree = %d %s", rec.Code, rec.Body)
	}
	if rec := e.do(t, http.MethodGet, "/api/ui-state/tree", "", nil); rec.Code != http.StatusOK || rec.Body.String() != treeV2 {
		t.Fatalf("GET tree v2: %d %q", rec.Code, rec.Body)
	}
	theme := `{"version":1,"mode":"light"}`
	if rec := e.do(t, http.MethodPut, "/api/ui-state/theme", theme, nil); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT theme = %d %s", rec.Code, rec.Body)
	}
	if rec := e.do(t, http.MethodGet, "/api/ui-state/theme", "", nil); rec.Code != http.StatusOK || rec.Body.String() != theme {
		t.Fatalf("GET theme = %d %q", rec.Code, rec.Body)
	}
	notes := `{"version":1,"notes":[{"id":"n1","body":"saved note"}]}`
	if rec := e.do(t, http.MethodPut, "/api/ui-state/notes", notes, nil); rec.Code != http.StatusNoContent {
		t.Fatalf("PUT notes = %d %s", rec.Code, rec.Body)
	}
	if rec := e.do(t, http.MethodGet, "/api/ui-state/notes", "", nil); rec.Code != http.StatusOK || rec.Body.String() != notes {
		t.Fatalf("GET notes = %d %q", rec.Code, rec.Body)
	}
	// Another account doesn't see it.
	other := map[string]string{"Cookie": SessionCookie + "=" + otherToken}
	if rec := e.do(t, http.MethodGet, "/api/ui-state/layout", "", other); rec.Code != http.StatusNotFound {
		t.Fatalf("other account: %d %s", rec.Code, rec.Body)
	}
	if rec := e.do(t, http.MethodGet, "/api/ui-state/notes", "", other); rec.Code != http.StatusNotFound {
		t.Fatalf("other account notes: %d %s", rec.Code, rec.Body)
	}
}

func TestUIStateRefusals(t *testing.T) {
	e := newEnv(t)
	cases := []struct {
		name, method, path, body string
		hdr                      map[string]string
		want                     int
	}{
		{"unknown key GET", http.MethodGet, "/api/ui-state/unknown", "", nil, http.StatusNotFound},
		{"unknown key PUT", http.MethodPut, "/api/ui-state/other", `{}`, nil, http.StatusNotFound},
		{"invalid JSON", http.MethodPut, "/api/ui-state/layout", `{"tabs":`, nil, http.StatusBadRequest},
		{"too big", http.MethodPut, "/api/ui-state/layout", `"` + strings.Repeat("x", 64<<10) + `"`, nil, http.StatusRequestEntityTooLarge},
		{"tree too big", http.MethodPut, "/api/ui-state/tree", `"` + strings.Repeat("x", 64<<10) + `"`, nil, http.StatusRequestEntityTooLarge},
		{"theme invalid JSON", http.MethodPut, "/api/ui-state/theme", `{"mode":`, nil, http.StatusBadRequest},
		{"theme too big", http.MethodPut, "/api/ui-state/theme", `"` + strings.Repeat("x", 64<<10) + `"`, nil, http.StatusRequestEntityTooLarge},
		{"signed out GET", http.MethodGet, "/api/ui-state/layout", "", map[string]string{"Cookie": SessionCookie + "=bad"}, http.StatusUnauthorized},
		{"signed out PUT", http.MethodPut, "/api/ui-state/layout", `{}`, map[string]string{"Cookie": SessionCookie + "=bad"}, http.StatusUnauthorized},
		{"theme signed out GET", http.MethodGet, "/api/ui-state/theme", "", map[string]string{"Cookie": SessionCookie + "=bad"}, http.StatusUnauthorized},
		{"foreign Origin", http.MethodPut, "/api/ui-state/layout", `{}`, map[string]string{"Origin": "http://evil.example.com"}, http.StatusForbidden},
		{"theme foreign Origin", http.MethodPut, "/api/ui-state/theme", `{"version":1,"mode":"dark"}`, map[string]string{"Origin": "http://evil.example.com"}, http.StatusForbidden},
	}
	for _, c := range cases {
		if rec := e.do(t, c.method, c.path, c.body, c.hdr); rec.Code != c.want {
			t.Errorf("%s: %d %s, want %d", c.name, rec.Code, rec.Body, c.want)
		}
	}
	if len(e.ui.m) != 0 {
		t.Fatalf("a refused request stored something: %v", e.ui.m)
	}
	// Exactly 64 KiB is fine.
	body := `"` + strings.Repeat("x", 64<<10-2) + `"`
	if rec := e.do(t, http.MethodPut, "/api/ui-state/tree", body, map[string]string{"X-Hostbud-Tree-Replace": "1"}); rec.Code != http.StatusNoContent {
		t.Fatalf("64 KiB tree: %d", rec.Code)
	}
}

func (f *fakeUIState) CompareUIStateForUser(ctx context.Context, user, key string, base, value json.RawMessage) (bool, error) {
	current, err := f.UIStateForUser(ctx, user, key)
	if errors.Is(err, store.ErrNotFound) {
		current = json.RawMessage(`null`)
	}
	if string(current) != string(base) {
		return false, nil
	}
	return true, f.PutUIStateForUser(ctx, user, key, value)
}

func TestConditionalTreeSave(t *testing.T) {
	e := newEnv(t)
	if r := e.do(t, http.MethodPut, "/api/ui-state/tree", `{}`, nil); r.Code != http.StatusPreconditionRequired {
		t.Fatalf("old browser write: %d", r.Code)
	}
	headers := map[string]string{"X-Hostbud-Tree-Compare": "1"}
	if r := e.do(t, http.MethodPut, "/api/ui-state/tree", `{"base":null,"value":{"projects":["a"]}}`, headers); r.Code != 204 {
		t.Fatalf("initial: %d %s", r.Code, r.Body)
	}
	if r := e.do(t, http.MethodPut, "/api/ui-state/tree", `{"base":null,"value":{"projects":["b"]}}`, headers); r.Code != 409 {
		t.Fatalf("stale: %d %s", r.Code, r.Body)
	}
	if r := e.do(t, http.MethodGet, "/api/ui-state/tree", "", nil); r.Body.String() != `{"projects":["a"]}` {
		t.Fatal(r.Body)
	}
}

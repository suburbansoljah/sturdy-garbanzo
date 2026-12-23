package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// fakeSite stands in for the published website: it serves the given files and a matching site-manifest.json.
func fakeSite(files map[string]string, wrongHashFor string) *httptest.Server {
	list := manifest{Generated: "2026-12-17T00:00:00Z"}
	for name, body := range files {
		hash := sum([]byte(body))
		if name == wrongHashFor {
			hash = sum([]byte("something else"))
		}
		list.Files = append(list.Files, manifestFile{Path: name, Hash: hash, Size: int64(len(body))})
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/site-manifest.json", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(list)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		if body, ok := files[name]; ok {
			_, _ = io.WriteString(w, body)
			return
		}
		http.NotFound(w, r)
	})
	return httptest.NewServer(mux)
}

func request(h http.Handler, method, target, host string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "http://"+host+target, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func localRequest(h http.Handler, method, target string) *httptest.ResponseRecorder {
	return request(h, method, target, "127.0.0.1:47831")
}

func TestServesTheAppFromInsideTheProgram(t *testing.T) {
	s := newServer(t.TempDir(), "")
	rec := localRequest(s, http.MethodGet, "/")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<") {
		t.Fatalf("expected the app page, got %d", rec.Code)
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("wrong content type %q", rec.Header().Get("Content-Type"))
	}
}

func TestStatusAndPing(t *testing.T) {
	s := newServer(t.TempDir(), "https://example.invalid/app")
	rec := localRequest(s, http.MethodGet, "/__portable/status")
	var got status
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.App != appName || !got.UpdateConfigured || got.Updated {
		t.Fatalf("unexpected status %+v", got)
	}
	if body := localRequest(s, http.MethodGet, "/__portable/ping").Body.String(); body != appName {
		t.Fatalf("unexpected ping answer %q", body)
	}
	if _, pinged := s.idleFor(); !pinged {
		t.Fatal("ping was not recorded")
	}
}

func TestRefusesOtherHostsAndUnsafePaths(t *testing.T) {
	s := newServer(t.TempDir(), "")
	if rec := request(s, http.MethodGet, "/", "evil.example"); rec.Code != http.StatusForbidden {
		t.Fatalf("other hosts should be refused, got %d", rec.Code)
	}
	for _, target := range []string{"/a%5Cb", "/..%5C..%5Cwindows", "/c:/windows/win.ini", "/.hidden"} {
		if rec := localRequest(s, http.MethodGet, target); rec.Code != http.StatusNotFound {
			t.Fatalf("%s should not be served, got %d", target, rec.Code)
		}
	}
}

func TestUpdateReplacesOnlyWhatChanged(t *testing.T) {
	files := map[string]string{
		"index.html":      "<!doctype html><title>new</title>",
		"assets/app.js":   "console.log('new')",
		"downloads/a b.txt": "a report form",
	}
	remote := fakeSite(files, "")
	defer remote.Close()
	dir := t.TempDir()
	s := newServer(dir, remote.URL)

	result, err := s.update()
	if err != nil {
		t.Fatal(err)
	}
	if result.Changed != len(files) {
		t.Fatalf("expected %d changed files, got %+v", len(files), result)
	}
	if body := localRequest(s, http.MethodGet, "/assets/app.js").Body.String(); body != files["assets/app.js"] {
		t.Fatalf("updated file not served, got %q", body)
	}
	if body := localRequest(s, http.MethodGet, "/downloads/a%20b.txt").Body.String(); body != files["downloads/a b.txt"] {
		t.Fatalf("file with a space not served, got %q", body)
	}
	if !s.hasUpdatedCopy() || s.lastUpdate() == "" {
		t.Fatal("the update was not recorded")
	}

	again, err := s.update()
	if err != nil {
		t.Fatal(err)
	}
	if again.Changed != 0 || again.Unchanged != len(files) {
		t.Fatalf("a second update should change nothing, got %+v", again)
	}
}

func TestUpdateFromEndpointNeedsPostAndSameOrigin(t *testing.T) {
	s := newServer(t.TempDir(), "")
	if rec := localRequest(s, http.MethodGet, "/__portable/update"); rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET should be refused, got %d", rec.Code)
	}
	req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:47831/__portable/update", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("a foreign origin should be refused, got %d", rec.Code)
	}
}

func TestBadDownloadLeavesTheCurrentAppAlone(t *testing.T) {
	files := map[string]string{"index.html": "<!doctype html><title>x</title>", "assets/app.js": "broken"}
	remote := fakeSite(files, "assets/app.js")
	defer remote.Close()
	dir := t.TempDir()
	s := newServer(dir, remote.URL)
	if _, err := s.update(); err == nil {
		t.Fatal("a download with the wrong fingerprint must fail")
	}
	if s.hasUpdatedCopy() {
		t.Fatal("a failed update must not replace the app")
	}
	if _, err := os.Stat(filepath.Join(dir, "site.new")); err == nil {
		t.Fatal("a failed update must clean up after itself")
	}
	if rec := localRequest(s, http.MethodGet, "/"); rec.Code != http.StatusOK {
		t.Fatalf("the built-in app should still be served, got %d", rec.Code)
	}
}

func TestChaptersAreFetchedOnceAndKept(t *testing.T) {
	remote := fakeSite(map[string]string{"nrs/NRS-1.html.json": `{"file":"NRS-1.html"}`}, "")
	s := newServer(t.TempDir(), remote.URL)
	if body := localRequest(s, http.MethodGet, "/nrs/NRS-1.html.json").Body.String(); !strings.Contains(body, "NRS-1") {
		t.Fatalf("chapter was not fetched, got %q", body)
	}
	remote.Close()
	if body := localRequest(s, http.MethodGet, "/nrs/NRS-1.html.json").Body.String(); !strings.Contains(body, "NRS-1") {
		t.Fatalf("chapter was not kept for offline use, got %q", body)
	}
	if rec := localRequest(s, http.MethodGet, "/nrs/NRS-2.html.json"); rec.Code != http.StatusNotFound {
		t.Fatalf("a chapter that cannot be fetched should be a 404, got %d", rec.Code)
	}
}

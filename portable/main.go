// PatrolAssist is a small portable launcher for the Capitol Police Patrol Assist web app.
// It serves the app from inside the program, opens it in an app-style browser window, keeps all
// data in the PatrolAssistData folder next to the program, and can pull newer app files and
// databases from the published site without touching anything the user has saved.
package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed all:site
var embedded embed.FS

// Set when the program is built (see .github/workflows/portable.yml).
var (
	updateURL  = ""
	buildStamp = "dev"
)

const (
	defaultPort = 47831
	appName     = "patrolassist"
)

type manifestFile struct {
	Path string `json:"path"`
	Hash string `json:"hash"`
	Size int64  `json:"size"`
}

type manifest struct {
	Generated string         `json:"generated"`
	Files     []manifestFile `json:"files"`
}

type status struct {
	App              string `json:"app"`
	Version          string `json:"version"`
	Updated          bool   `json:"updated"`
	LastUpdate       string `json:"lastUpdate"`
	UpdateConfigured bool   `json:"updateConfigured"`
}

type updateResult struct {
	Changed   int    `json:"changed"`
	Unchanged int    `json:"unchanged"`
	Generated string `json:"generated"`
}

type server struct {
	dataDir string
	baseURL string
	client  *http.Client

	mu       sync.RWMutex
	pingMu   sync.Mutex
	lastPing time.Time
	pinged   bool
}

func newServer(dataDir, baseURL string) *server {
	if baseURL != "" && !strings.HasSuffix(baseURL, "/") {
		baseURL += "/"
	}
	return &server{
		dataDir: dataDir,
		baseURL: baseURL,
		client:  &http.Client{Timeout: 60 * time.Second},
	}
}

func (s *server) siteDir() string   { return filepath.Join(s.dataDir, "site") }
func (s *server) cacheDir() string  { return filepath.Join(s.dataDir, "cache") }
func (s *server) stampFile() string { return filepath.Join(s.dataDir, "last-update.txt") }

func (s *server) hasUpdatedCopy() bool {
	_, err := os.Stat(filepath.Join(s.siteDir(), "index.html"))
	return err == nil
}

func (s *server) lastUpdate() string {
	data, err := os.ReadFile(s.stampFile())
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}

// readSite returns a file from the updated copy when there is one, otherwise from inside the program.
func (s *server) readSite(name string) ([]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.hasUpdatedCopy() {
		return os.ReadFile(filepath.Join(s.siteDir(), filepath.FromSlash(name)))
	}
	return embedded.ReadFile("site/" + name)
}

func sum(data []byte) string {
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:])
}

// cleanName turns a request path into a safe file name inside the site, or "" if it is not safe.
func cleanName(urlPath string) string {
	name := strings.TrimPrefix(path.Clean("/"+urlPath), "/")
	if strings.HasSuffix(urlPath, "/") || name == "" {
		name = path.Join(name, "index.html")
	}
	if strings.ContainsAny(name, "\\:") || strings.HasPrefix(name, ".") {
		return ""
	}
	return name
}

func escapePath(name string) string {
	parts := strings.Split(name, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}

func (s *server) fetch(address string) ([]byte, error) {
	response, err := s.client.Get(address)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the site answered %d", response.StatusCode)
	}
	return io.ReadAll(response.Body)
}

func (s *server) download(name string) ([]byte, error) {
	return s.fetch(s.baseURL + escapePath(name))
}

// cachedOrFetch serves an NRS chapter from the local cache, or fetches it once from the published site.
func (s *server) cachedOrFetch(name string) ([]byte, error) {
	cached := filepath.Join(s.cacheDir(), filepath.FromSlash(name))
	if data, err := os.ReadFile(cached); err == nil {
		return data, nil
	}
	data, err := s.download(name)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(cached), 0o755); err == nil {
		_ = os.WriteFile(cached, data, 0o644)
	}
	return data, nil
}

// update downloads the files that changed on the published site into a new folder, checks every
// fingerprint, and only then swaps the new folder in. User data lives in the browser profile and is never touched.
func (s *server) update() (updateResult, error) {
	var result updateResult
	if s.baseURL == "" {
		return result, errors.New("this copy has no update address")
	}
	raw, err := s.fetch(s.baseURL + "site-manifest.json?t=" + strconv.FormatInt(time.Now().Unix(), 10))
	if err != nil {
		return result, err
	}
	var list manifest
	if err := json.Unmarshal(raw, &list); err != nil || len(list.Files) == 0 {
		return result, errors.New("the update list could not be read")
	}

	newDir := filepath.Join(s.dataDir, "site.new")
	_ = os.RemoveAll(newDir)
	if err := os.MkdirAll(newDir, 0o755); err != nil {
		return result, err
	}
	fail := func(problem error) (updateResult, error) {
		_ = os.RemoveAll(newDir)
		return updateResult{}, problem
	}

	for _, file := range list.Files {
		name := cleanName(file.Path)
		if name == "" || strings.HasPrefix(name, "nrs/") {
			continue
		}
		var data []byte
		if local, readErr := s.readSite(name); readErr == nil && sum(local) == file.Hash {
			data = local
			result.Unchanged++
		} else {
			downloaded, downloadErr := s.download(name)
			if downloadErr != nil {
				return fail(downloadErr)
			}
			if sum(downloaded) != file.Hash {
				return fail(fmt.Errorf("%s did not download correctly", name))
			}
			data = downloaded
			result.Changed++
		}
		destination := filepath.Join(newDir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(destination), 0o755); err != nil {
			return fail(err)
		}
		if err := os.WriteFile(destination, data, 0o644); err != nil {
			return fail(err)
		}
	}
	if _, err := os.Stat(filepath.Join(newDir, "index.html")); err != nil {
		return fail(errors.New("the update did not include the app"))
	}
	if result.Changed == 0 {
		_ = os.RemoveAll(newDir)
		result.Generated = list.Generated
		return result, nil
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	oldDir := filepath.Join(s.dataDir, "site.old")
	_ = os.RemoveAll(oldDir)
	if _, err := os.Stat(s.siteDir()); err == nil {
		if err := os.Rename(s.siteDir(), oldDir); err != nil {
			_ = os.RemoveAll(newDir)
			return updateResult{}, err
		}
	}
	if err := os.Rename(newDir, s.siteDir()); err != nil {
		_ = os.Rename(oldDir, s.siteDir())
		_ = os.RemoveAll(newDir)
		return updateResult{}, err
	}
	_ = os.RemoveAll(oldDir)
	_ = os.RemoveAll(filepath.Join(s.cacheDir(), "nrs"))
	_ = os.WriteFile(s.stampFile(), []byte(time.Now().Format("2006-01-02 15:04")), 0o644)
	result.Generated = list.Generated
	return result, nil
}

func contentType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".html", ".htm":
		return "text/html; charset=utf-8"
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".json":
		return "application/json; charset=utf-8"
	case ".webmanifest":
		return "application/manifest+json"
	case ".svg":
		return "image/svg+xml"
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".ico":
		return "image/x-icon"
	case ".woff2":
		return "font/woff2"
	case ".docx":
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	case ".pdf":
		return "application/pdf"
	case ".txt":
		return "text/plain; charset=utf-8"
	}
	return "application/octet-stream"
}

func (s *server) writeJSON(w http.ResponseWriter, code int, value interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(value)
}

func (s *server) touch() {
	s.pingMu.Lock()
	s.lastPing = time.Now()
	s.pinged = true
	s.pingMu.Unlock()
}

func (s *server) idleFor() (time.Duration, bool) {
	s.pingMu.Lock()
	defer s.pingMu.Unlock()
	return time.Since(s.lastPing), s.pinged
}

func localHost(host string) bool {
	return strings.HasPrefix(host, "127.0.0.1:") || strings.HasPrefix(host, "localhost:")
}

func (s *server) serveStatic(w http.ResponseWriter, r *http.Request) {
	name := cleanName(r.URL.Path)
	if name == "" {
		http.NotFound(w, r)
		return
	}
	data, err := s.readSite(name)
	if err != nil && s.baseURL != "" && strings.HasPrefix(name, "nrs/") {
		data, err = s.cachedOrFetch(name)
	}
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", contentType(name))
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Only this computer, and only pages served by this program, may talk to it.
	if !localHost(r.Host) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	switch r.URL.Path {
	case "/__portable/ping":
		s.touch()
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.WriteString(w, appName)
		return
	case "/__portable/status":
		s.writeJSON(w, http.StatusOK, status{
			App:              appName,
			Version:          buildStamp,
			Updated:          s.hasUpdatedCopy(),
			LastUpdate:       s.lastUpdate(),
			UpdateConfigured: s.baseURL != "",
		})
		return
	case "/__portable/update":
		if r.Method != http.MethodPost {
			http.Error(w, "use POST", http.StatusMethodNotAllowed)
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		result, err := s.update()
		if err != nil {
			s.writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		s.writeJSON(w, http.StatusOK, result)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "not allowed", http.StatusMethodNotAllowed)
		return
	}
	s.serveStatic(w, r)
}

func pageURL(port int) string {
	return fmt.Sprintf("http://127.0.0.1:%d/", port)
}

func preferredPort(dataDir string) int {
	if data, err := os.ReadFile(filepath.Join(dataDir, "port.txt")); err == nil {
		if number, convErr := strconv.Atoi(strings.TrimSpace(string(data))); convErr == nil && number >= 1024 && number < 65000 {
			return number
		}
	}
	return defaultPort
}

func alreadyRunning(port int) bool {
	client := &http.Client{Timeout: 700 * time.Millisecond}
	response, err := client.Get(pageURL(port) + "__portable/ping")
	if err != nil {
		return false
	}
	defer response.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(response.Body, 64))
	return strings.TrimSpace(string(body)) == appName
}

func listenNear(port int) (net.Listener, int, error) {
	var lastErr error
	for candidate := port; candidate < port+20; candidate++ {
		listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", candidate))
		if err == nil {
			return listener, candidate, nil
		}
		lastErr = err
	}
	return nil, 0, lastErr
}

func fatal(message string) {
	if exe, err := os.Executable(); err == nil {
		_ = os.WriteFile(filepath.Join(filepath.Dir(exe), "PatrolAssist-error.txt"), []byte(message+"\n"), 0o644)
	}
	fmt.Fprintln(os.Stderr, message)
	os.Exit(1)
}

func main() {
	exe, err := os.Executable()
	if err != nil {
		fatal("Could not find the program folder: " + err.Error())
	}
	dataDir := os.Getenv("PATROL_DATA")
	if dataDir == "" {
		dataDir = filepath.Join(filepath.Dir(exe), "PatrolAssistData")
	}
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		fatal("Could not create the data folder " + dataDir + ": " + err.Error())
	}

	port := preferredPort(dataDir)
	if alreadyRunning(port) {
		openWindow(pageURL(port), dataDir)
		return
	}
	listener, port, err := listenNear(port)
	if err != nil {
		fatal("Could not start the local server: " + err.Error())
	}
	_ = os.WriteFile(filepath.Join(dataDir, "port.txt"), []byte(strconv.Itoa(port)), 0o644)

	s := newServer(dataDir, updateURL)
	go func() { _ = http.Serve(listener, s) }()
	started := time.Now()

	if os.Getenv("PATROL_NO_BROWSER") == "1" {
		fmt.Println("listening on", pageURL(port))
		select {}
	}

	// Close the program a few minutes after the window stops checking in.
	go func() {
		for {
			time.Sleep(10 * time.Second)
			idle, pinged := s.idleFor()
			if (pinged && idle > 5*time.Minute) || (!pinged && time.Since(started) > 5*time.Minute) {
				os.Exit(0)
			}
		}
	}()

	cmd := openWindow(pageURL(port), dataDir)
	if cmd != nil {
		_ = cmd.Wait()
		if time.Since(started) > 8*time.Second {
			return
		}
	}
	select {}
}

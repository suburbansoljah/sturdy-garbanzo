//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
)

// browserCandidates lists Microsoft Edge first, then Google Chrome. Both ship with, or install on, Windows.
func browserCandidates() []string {
	var list []string
	for _, parts := range [][]string{
		{"Microsoft", "Edge", "Application", "msedge.exe"},
		{"Google", "Chrome", "Application", "chrome.exe"},
	} {
		for _, base := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
			if base == "" {
				continue
			}
			list = append(list, filepath.Join(append([]string{base}, parts...)...))
		}
	}
	return list
}

// openWindow opens the app in its own app-style window. The browser keeps its profile (and so all of
// the user's saved data) in the PatrolAssistData folder, so nothing is stored anywhere else.
func openWindow(address, dataDir string) *exec.Cmd {
	for _, browser := range browserCandidates() {
		if _, err := os.Stat(browser); err != nil {
			continue
		}
		cmd := exec.Command(browser,
			"--app="+address,
			"--user-data-dir="+filepath.Join(dataDir, "profile"),
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-background-mode",
		)
		if err := cmd.Start(); err == nil {
			return cmd
		}
	}
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", address).Start()
	return nil
}

//go:build !windows

package main

import (
	"fmt"
	"os/exec"
)

// openWindow is only used for testing on other systems; the real program targets Windows.
func openWindow(address, dataDir string) *exec.Cmd {
	fmt.Println("Open this address in a browser:", address, "(data folder:", dataDir+")")
	return nil
}

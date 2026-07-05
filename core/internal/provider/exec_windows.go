//go:build windows

package provider

import (
	"os/exec"
)

func getpgid(pid int) (int, error) {
	return pid, nil
}

func terminateProcessGroup(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	cmd.Process.Kill()
}

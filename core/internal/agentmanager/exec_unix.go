//go:build darwin || linux

package agentmanager

import (
	"os"
	"os/exec"
	"syscall"
	"time"
)

func terminateProcessGroup(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	pgid, err := syscall.Getpgid(cmd.Process.Pid)
	if err != nil {
		cmd.Process.Kill()
		return
	}
	proc, _ := os.FindProcess(-pgid)
	if proc != nil {
		proc.Signal(os.Interrupt)
	}
	time.Sleep(300 * time.Millisecond)
	if cmd.ProcessState != nil && cmd.ProcessState.Exited() {
		return
	}
	proc, _ = os.FindProcess(-pgid)
	if proc != nil {
		proc.Signal(os.Kill)
	}
}

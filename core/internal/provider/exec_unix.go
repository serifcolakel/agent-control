//go:build darwin || linux

package provider

import (
	"os"
	"os/exec"
	"syscall"
	"time"
)

func getpgid(pid int) (int, error) {
	return syscall.Getpgid(pid)
}

func terminateProcessGroup(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	pgid, err := getpgid(cmd.Process.Pid)
	if err != nil {
		cmd.Process.Kill()
		return
	}
	proc, _ := os.FindProcess(-pgid)
	if proc != nil {
		proc.Signal(os.Interrupt)
	}
	time.Sleep(150 * time.Millisecond)
	if cmd.ProcessState != nil && cmd.ProcessState.Exited() {
		return
	}
	proc, _ = os.FindProcess(-pgid)
	if proc != nil {
		proc.Signal(os.Kill)
	}
}

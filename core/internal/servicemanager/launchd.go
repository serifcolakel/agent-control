package servicemanager

import (
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// WritePlist writes the service file content to the specified path.
func WritePlist(plistPath, content string) string {
	p := filepath.Clean(plistPath)
	os.MkdirAll(filepath.Dir(p), 0755)
	if err := os.WriteFile(p, []byte(content), 0644); err != nil {
		slog.Error("failed to write service file", "path", p, "error", err)
	}
	return p
}

// Bootstrap installs and starts the service using the native service manager.
func Bootstrap(plistPath, label string) {
	system := runtime.GOOS
	agentID := strings.Replace(label, "com.agentctrl.", "", 1)
	p := filepath.Clean(plistPath)

	switch system {
	case "darwin":
		bootstrapDarwin(p, label, agentID)
	case "linux":
		bootstrapLinux(agentID)
	case "windows":
		bootstrapWindows(agentID, p)
	default:
		slog.Warn("bootstrap: unsupported system", "system", system)
	}
}

// Bootout stops and removes the service using the native service manager.
func Bootout(label string) {
	system := runtime.GOOS
	agentID := strings.Replace(label, "com.agentctrl.", "", 1)

	switch system {
	case "darwin":
		bootoutDarwin(label)
	case "linux":
		bootoutLinux(agentID)
	case "windows":
		bootoutWindows(agentID)
	default:
		slog.Warn("bootout: unsupported system", "system", system)
	}
}

func bootstrapDarwin(plistPath, label, agentID string) {
	uid, err := exec.Command("id", "-u").Output()
	if err != nil {
		slog.Error("failed to get uid", "error", err)
		return
	}
	uidStr := strings.TrimSpace(string(uid))
	target := fmt.Sprintf("gui/%s/%s", uidStr, label)

	runLaunchctl([]string{"bootout", target})
	runLaunchctl([]string{"bootstrap", "gui/" + uidStr, plistPath})
	runLaunchctl([]string{"enable", target})
	_ = agentID
}

func bootstrapLinux(agentID string) {
	systemctl("daemon-reload")

	// Try timer first, then service
	if rc := systemctl("enable", "agentctrl-"+agentID+".timer"); rc == 0 {
		systemctl("start", "agentctrl-"+agentID+".timer")
	} else {
		systemctl("enable", "agentctrl-"+agentID+".service")
		systemctl("start", "agentctrl-"+agentID+".service")
	}
}

func bootstrapWindows(agentID, plistPath string) {
	taskName := "AgentCtrl_" + agentID
	exec.Command("schtasks", "/create", "/xml", plistPath, "/tn", taskName, "/f").Run()
	exec.Command("schtasks", "/run", "/tn", taskName).Run()
}

func bootoutDarwin(label string) {
	uid, err := exec.Command("id", "-u").Output()
	if err != nil {
		runLaunchctl([]string{"bootout", label})
		return
	}
	runLaunchctl([]string{"bootout", fmt.Sprintf("gui/%s/%s", strings.TrimSpace(string(uid)), label)})
}

func bootoutLinux(agentID string) {
	systemctl("stop", "agentctrl-"+agentID+".timer")
	systemctl("disable", "agentctrl-"+agentID+".timer")
	systemctl("stop", "agentctrl-"+agentID+".service")
	systemctl("disable", "agentctrl-"+agentID+".service")
}

func bootoutWindows(agentID string) {
	taskName := "AgentCtrl_" + agentID
	exec.Command("schtasks", "/end", "/tn", taskName).Run()
	exec.Command("schtasks", "/delete", "/tn", taskName, "/f").Run()
}

func runLaunchctl(args []string) {
	exec.Command("launchctl", args...).Run()
}

func systemctl(args ...string) int {
	cmd := exec.Command("systemctl", append([]string{"--user"}, args...)...)
	if err := cmd.Run(); err != nil {
		if exitErr, ok := err.(*exec.ExitError); ok {
			return exitErr.ExitCode()
		}
		return -1
	}
	return 0
}

package provider

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/config"
)

// InstallTool returns the recommended install command for a CLI tool on the
// current platform, the command output, and whether it succeeded.
type InstallResult struct {
	Success  bool   `json:"success"`
	Command  string `json:"command"`
	Stdout   string `json:"stdout,omitempty"`
	Stderr   string `json:"stderr,omitempty"`
	ExitCode int    `json:"exit_code"`
	Error    string `json:"error,omitempty"`
}

var installCommands = map[string]map[string][2]string{
	"opencode": {
		"darwin":  {"bash", "curl -fsSL https://opencode.ai/install | bash"},
		"linux":   {"bash", "curl -fsSL https://opencode.ai/install | bash"},
		"windows": {"powershell", "scoop install opencode"},
	},
	"codex": {
		"darwin":  {"bash", "curl -fsSL https://chatgpt.com/codex/install.sh | sh"},
		"linux":   {"bash", "curl -fsSL https://chatgpt.com/codex/install.sh | sh"},
		"windows": {"powershell", `powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`},
	},
	"claude": {
		"darwin":  {"bash", "curl -fsSL https://claude.ai/install.sh | bash"},
		"linux":   {"bash", "curl -fsSL https://claude.ai/install.sh | bash"},
		"windows": {"powershell", "irm https://claude.ai/install.ps1 | iex"},
	},
	"gemini": {
		"darwin":  {"bash", "npm install -g @google/gemini-cli"},
		"linux":   {"bash", "npm install -g @google/gemini-cli"},
		"windows": {"powershell", "npm install -g @google/gemini-cli"},
	},
	"copilot": {
		"darwin":  {"bash", "npm install -g @github/cli-copilot"},
		"linux":   {"bash", "npm install -g @github/cli-copilot"},
		"windows": {"powershell", "npm install -g @github/cli-copilot"},
	},
}

var fallbackInstall = map[string][]struct{ shell, cmd string }{
	"opencode": {{"bash", "npm install -g opencode-ai"}},
	"codex":    {{"bash", "npm install -g @openai/codex"}},
	"claude": {
		{"bash", "npm install -g @anthropic-ai/claude-code"},
	},
	"gemini": {{"bash", "brew install gemini-cli"}},
}

var toolHelp = map[string]string{
	"opencode": "Open-source AI coding agent for the terminal.",
	"codex":    "OpenAI's coding agent — runs locally from your terminal.",
	"claude":   "Anthropic's official command-line agent for software engineering.",
	"gemini":   "Google's Gemini AI CLI with 1M token context window.",
	"copilot":  "GitHub Copilot CLI — AI pair programmer in your terminal.",
}

// KnownTools returns the list of all known CLI tool IDs.
func KnownTools() []string {
	ids := make([]string, 0, len(installCommands))
	for id := range installCommands {
		ids = append(ids, id)
	}
	return ids
}

// ToolInfo returns metadata about a tool.
type ToolInfo struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Installed      bool   `json:"installed"`
	BinaryPath     string `json:"binary_path"`
	Help           string `json:"help"`
	InstallCommand string `json:"install_command"`
	Platform       string `json:"platform"`
}

func ToolInfoFor(toolID string) ToolInfo {
	platform := currentPlatform()
	binaryPath, _ := exec.LookPath(toolID)
	return ToolInfo{
		ID:             toolID,
		Name:           strings.Title(toolID),
		Installed:      binaryPath != "",
		BinaryPath:     binaryPath,
		Help:           toolHelp[toolID],
		InstallCommand: installCommandFor(toolID),
		Platform:       platform,
	}
}

func installCommandFor(toolID string) string {
	platform := currentPlatform()
	if entry, ok := installCommands[toolID]; ok {
		if cmd, ok := entry[platform]; ok {
			return cmd[1]
		}
		for _, cmd := range entry {
			return cmd[1]
		}
	}
	return ""
}

func currentPlatform() string {
	switch runtime.GOOS {
	case "darwin":
		return "darwin"
	case "linux":
		return "linux"
	case "windows":
		return "windows"
	default:
		return "linux"
	}
}

// ToolsStatusResult holds installation status for all known CLI tools.
type ToolsStatusResult struct {
	Items    []ToolInfo `json:"items"`
	Platform string     `json:"platform"`
}

func AllToolsStatus() ToolsStatusResult {
	items := make([]ToolInfo, 0, len(installCommands))
	for id := range installCommands {
		items = append(items, ToolInfoFor(id))
	}
	return ToolsStatusResult{Items: items, Platform: currentPlatform()}
}

// ListModels returns the list of available models for a tool by running its
// models command (e.g. "opencode models" or "codex debug models").
func ListModels(toolID string) ([]string, error) {
	info := ToolInfoFor(toolID)
	if !info.Installed {
		return nil, fmt.Errorf("%s is not installed", toolID)
	}
	tools, err := config.GetCliTools()
	if err != nil {
		return nil, err
	}
	var modelsCmd string
	for _, t := range tools {
		if t.ID == toolID && t.ModelsCommand != "" {
			modelsCmd = t.ModelsCommand
			break
		}
	}
	if modelsCmd == "" {
		return []string{}, nil
	}
	parts := strings.SplitN(modelsCmd, " ", 2)
	bin := parts[0]
	args := []string{}
	if len(parts) > 1 {
		args = strings.Split(parts[1], " ")
	}
	cmd := exec.Command(bin, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("run models command: %w, stderr: %s", err, strings.TrimSpace(stderr.String()))
	}
	out := strings.TrimSpace(stdout.String())
	if out == "" {
		return []string{}, nil
	}
	// Some tools (e.g. codex) return JSON: {"models":[{"slug":"gpt-5.5",...}]}
	if strings.HasPrefix(out, "{") {
		var parsed struct {
			Models []struct {
				Slug string `json:"slug"`
			} `json:"models"`
		}
		if err := json.Unmarshal([]byte(out), &parsed); err == nil && len(parsed.Models) > 0 {
			models := make([]string, 0, len(parsed.Models))
			for _, m := range parsed.Models {
				if m.Slug != "" {
					models = append(models, m.Slug)
				}
			}
			return models, nil
		}
	}
	// Fallback: one model per line (e.g. opencode models)
	lines := strings.Split(out, "\n")
	var models []string
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line != "" {
			models = append(models, line)
		}
	}
	return models, nil
}

// DetectTool checks if a CLI tool is installed and on PATH.
func DetectTool(toolID string) bool {
	if toolID == "" {
		return false
	}
	if path, err := exec.LookPath(toolID); err == nil && path != "" {
		return true
	}
	for _, dir := range commonBinDirs() {
		if info, err := os.Stat(filepath.Join(dir, toolID)); err == nil && !info.IsDir() {
			return true
		}
	}
	return false
}

func commonBinDirs() []string {
	var dirs []string
	seen := map[string]bool{}

	home, _ := os.UserHomeDir()
	if home != "" {
		matches, _ := filepath.Glob(filepath.Join(home, ".nvm/versions/node/*/bin"))
		for _, m := range matches {
			if !seen[m] {
				dirs = append(dirs, m)
				seen[m] = true
			}
		}
		for _, d := range []string{".local/bin", "bin"} {
			p := filepath.Join(home, d)
			if !seen[p] {
				dirs = append(dirs, p)
				seen[p] = true
			}
		}
	}

	for _, d := range []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"} {
		if !seen[d] {
			dirs = append(dirs, d)
			seen[d] = true
		}
	}

	if currentPlatform() == "windows" {
		if appdata := os.Getenv("APPDATA"); appdata != "" {
			if !seen[appdata+"\\npm"] {
				dirs = append(dirs, appdata+"\\npm")
			}
		}
	}

	return dirs
}

// InstallTool installs a CLI tool for the current platform.
func InstallTool(toolID string, timeout int) InstallResult {
	if timeout <= 0 {
		timeout = 120
	}
	platform := currentPlatform()

	entry, ok := installCommands[toolID]
	if !ok {
		return InstallResult{Success: false, Error: fmt.Sprintf("Unknown tool: %s", toolID)}
	}

	var commandsToTry []struct{ shell, cmd string }
	if cmd, ok := entry[platform]; ok {
		commandsToTry = append(commandsToTry, struct{ shell, cmd string }{cmd[0], cmd[1]})
	}
	commandsToTry = append(commandsToTry, fallbackInstall[toolID]...)

	lastError := ""
	for _, attempt := range commandsToTry {
		slog.Info("Installing tool", "tool", toolID, "command", attempt.cmd)

		var cmd *exec.Cmd
		if attempt.shell == "powershell" {
			cmd = exec.Command("powershell", "-Command", attempt.cmd)
		} else {
			cmd = exec.Command("/bin/sh", "-c", attempt.cmd)
		}

		cmd.Env = append(os.Environ(), "CI=true", "GIT_TERMINAL_PROMPT=0")

		var stdout, stderr bytes.Buffer
		cmd.Stdout = &stdout
		cmd.Stderr = &stderr

		if err := cmd.Start(); err != nil {
			lastError = err.Error()
			continue
		}

		done := make(chan error, 1)
		go func() {
			done <- cmd.Wait()
		}()

		select {
		case <-time.After(time.Duration(timeout) * time.Second):
			cmd.Process.Kill()
			lastError = fmt.Sprintf("install timed out after %ds", timeout)

		case err := <-done:
			if err != nil {
				lastError = strings.TrimSpace(stderr.String())
				if lastError == "" {
					lastError = fmt.Sprintf("exit code %d", cmd.ProcessState.ExitCode())
				}
				continue
			}
			if DetectTool(toolID) {
				return InstallResult{
					Success:  true,
					Command:  attempt.cmd,
					Stdout:   strings.TrimSpace(stdout.String()),
					Stderr:   strings.TrimSpace(stderr.String()),
					ExitCode: 0,
				}
			}
			lastError = fmt.Sprintf("command succeeded but %s not found on PATH after install", toolID)
		}
	}

	return InstallResult{
		Success: false,
		Error:   lastError,
		Command: commandsToTry[0].cmd,
	}
}

// EnsureTool checks if a tool is available and optionally installs it.
func EnsureTool(toolID string, autoInstall bool) bool {
	if DetectTool(toolID) {
		return true
	}
	if !autoInstall {
		return false
	}
	result := InstallTool(toolID, 120)
	return result.Success
}

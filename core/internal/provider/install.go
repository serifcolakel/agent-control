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
	"sort"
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
		"darwin":  {"bash", "brew install copilot-cli"},
		"linux":   {"bash", "brew install copilot-cli"},
		"windows": {"powershell", "npm install -g @github/copilot"},
	},
	"gh": {
		"darwin":  {"bash", "brew install gh"},
		"linux":   {"bash", "brew install gh"},
		"windows": {"powershell", "scoop install gh"},
	},
	"glab": {
		"darwin":  {"bash", "brew install glab"},
		"linux":   {"bash", "brew install glab"},
		"windows": {"powershell", "scoop install glab"},
	},
	"jq": {
		"darwin":  {"bash", "brew install jq"},
		"linux":   {"bash", "brew install jq"},
		"windows": {"powershell", "scoop install jq"},
	},
	"rg": {
		"darwin":  {"bash", "brew install ripgrep"},
		"linux":   {"bash", "brew install ripgrep"},
		"windows": {"powershell", "scoop install ripgrep"},
	},
	"fd": {
		"darwin":  {"bash", "brew install fd"},
		"linux":   {"bash", "brew install fd"},
		"windows": {"powershell", "scoop install fd"},
	},
	"fzf": {
		"darwin":  {"bash", "brew install fzf"},
		"linux":   {"bash", "brew install fzf"},
		"windows": {"powershell", "scoop install fzf"},
	},
	"bat": {
		"darwin":  {"bash", "brew install bat"},
		"linux":   {"bash", "brew install bat"},
		"windows": {"powershell", "scoop install bat"},
	},
	"lazygit": {
		"darwin":  {"bash", "brew install lazygit"},
		"linux":   {"bash", "brew install lazygit"},
		"windows": {"powershell", "scoop install lazygit"},
	},
	"delta": {
		"darwin":  {"bash", "brew install git-delta"},
		"linux":   {"bash", "brew install git-delta"},
		"windows": {"powershell", "scoop install delta"},
	},
	"yq": {
		"darwin":  {"bash", "brew install yq"},
		"linux":   {"bash", "brew install yq"},
		"windows": {"powershell", "scoop install yq"},
	},
	"kubectl": {
		"darwin":  {"bash", "brew install kubectl"},
		"linux":   {"bash", "brew install kubectl"},
		"windows": {"powershell", "scoop install kubectl"},
	},
	"terraform": {
		"darwin":  {"bash", "brew tap hashicorp/tap && brew install hashicorp/tap/terraform"},
		"linux":   {"bash", "brew tap hashicorp/tap && brew install hashicorp/tap/terraform"},
		"windows": {"powershell", "scoop install terraform"},
	},
	"aws": {
		"darwin":  {"bash", "brew install awscli"},
		"linux":   {"bash", "brew install awscli"},
		"windows": {"powershell", "scoop install aws"},
	},
	"uv": {
		"darwin":  {"bash", "brew install uv"},
		"linux":   {"bash", "brew install uv"},
		"windows": {"powershell", "scoop install uv"},
	},
	"bun": {
		"darwin":  {"bash", "brew install oven-sh/bun/bun"},
		"linux":   {"bash", "brew install oven-sh/bun/bun"},
		"windows": {"powershell", "scoop install bun"},
	},
	"pnpm": {
		"darwin":  {"bash", "brew install pnpm"},
		"linux":   {"bash", "brew install pnpm"},
		"windows": {"powershell", "scoop install pnpm"},
	},
	"rtk": {
		"darwin":  {"bash", "brew install rtk"},
		"linux":   {"bash", "brew install rtk"},
		"windows": {"powershell", "scoop install rtk"},
	},
	"codebase-memory-mcp": {
		"darwin":  {"bash", "pipx install codebase-memory-mcp"},
		"linux":   {"bash", "pipx install codebase-memory-mcp"},
		"windows": {"powershell", "pip install codebase-memory-mcp"},
	},
}

// setupCommands are post-install configuration steps that wire a tool into the
// supported assistant CLIs (Claude Code, Codex, Gemini, OpenCode). Each tool
// runs its steps in order; a setup is successful when every step succeeds.
var setupCommands = map[string][]struct{ label, cmd string }{
	"rtk": {
		{"Claude Code", "rtk init -g --auto-patch"},
		{"OpenCode", "rtk init -g --opencode"},
		{"Codex CLI", "rtk init -g --codex"},
		{"Gemini CLI", "rtk init -g --gemini"},
	},
	"codebase-memory-mcp": {
		{"MCP clients", "codebase-memory-mcp install -y"},
	},
}

var fallbackInstall = map[string][]struct{ shell, cmd string }{
	"opencode": {{"bash", "npm install -g opencode-ai"}},
	"codex":    {{"bash", "npm install -g @openai/codex"}},
	"claude": {
		{"bash", "npm install -g @anthropic-ai/claude-code"},
	},
	"gemini":  {{"bash", "brew install gemini-cli"}},
	"copilot": {{"bash", "npm install -g @github/copilot"}},
	"glab":    {{"bash", "go install gitlab.com/gitlab-org/cli/cmd/glab@latest"}},
	"bat":     {{"bash", "apt-get install -y bat"}},
	"fd":      {{"bash", "apt-get install -y fd-find"}},
	"rg":      {{"bash", "apt-get install -y ripgrep"}},
	"jq":      {{"bash", "apt-get install -y jq"}},
	"yq":      {{"bash", "go install github.com/mikefarah/yq/v4@latest"}},
	"uv":      {{"bash", "pipx install uv"}},
	"bun":     {{"bash", "curl -fsSL https://bun.sh/install | bash"}},
	"pnpm":    {{"bash", "npm install -g pnpm"}},
	"codebase-memory-mcp": {
		{"bash", "npm install -g codebase-memory-mcp"},
		{"bash", "uv tool install codebase-memory-mcp"},
	},
}

var toolNames = map[string]string{
	"gh":                  "GitHub CLI",
	"glab":                "GitLab CLI",
	"jq":                  "jq",
	"rg":                  "ripgrep",
	"fd":                  "fd",
	"fzf":                 "fzf",
	"bat":                 "bat",
	"lazygit":             "lazygit",
	"delta":               "git-delta",
	"yq":                  "yq",
	"kubectl":             "kubectl",
	"terraform":           "Terraform",
	"aws":                 "AWS CLI",
	"uv":                  "uv",
	"bun":                 "Bun",
	"pnpm":                "pnpm",
	"rtk":                 "rtk",
	"codebase-memory-mcp": "Codebase Memory MCP",
}

var toolHelp = map[string]string{
	"opencode":            "Open-source AI coding agent for the terminal.",
	"codex":               "OpenAI's coding agent — runs locally from your terminal.",
	"claude":              "Anthropic's official command-line agent for software engineering.",
	"gemini":              "Google's Gemini AI CLI with 1M token context window.",
	"copilot":             "GitHub Copilot CLI — AI pair programmer in your terminal.",
	"gh":                  "GitHub CLI — work with issues, PRs, and repos from the terminal.",
	"glab":                "GitLab CLI — manage merge requests, issues, and pipelines.",
	"jq":                  "Command-line JSON processor for inspecting and transforming data.",
	"rg":                  "ripgrep — fast recursive code search.",
	"fd":                  "Fast and user-friendly alternative to find.",
	"fzf":                 "General-purpose fuzzy finder for the command line.",
	"bat":                 "cat clone with syntax highlighting and Git integration.",
	"lazygit":             "Simple terminal UI for Git commands.",
	"delta":               "git-delta — syntax-highlighting pager for git diffs.",
	"yq":                  "Command-line YAML/JSON/XML processor.",
	"kubectl":             "Kubernetes command-line tool.",
	"terraform":           "Infrastructure as code CLI by HashiCorp.",
	"aws":                 "Amazon Web Services command-line interface.",
	"uv":                  "Extremely fast Python package and project manager.",
	"bun":                 "Fast all-in-one JavaScript runtime and package manager.",
	"pnpm":                "Fast, disk space efficient package manager.",
	"rtk":                 "Token-optimizing CLI proxy that compresses command output for LLMs. Sets up hooks for Claude, Codex, Gemini and OpenCode.",
	"codebase-memory-mcp": "MCP server that indexes repositories into a knowledge graph. Auto-configures MCP for Claude, Codex, Gemini and OpenCode.",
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
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	Installed      bool     `json:"installed"`
	BinaryPath     string   `json:"binary_path"`
	Help           string   `json:"help"`
	InstallCommand string   `json:"install_command"`
	Platform       string   `json:"platform"`
	HasSetup       bool     `json:"has_setup"`
	SetupCommands  []string `json:"setup_commands,omitempty"`
}

func ToolInfoFor(toolID string) ToolInfo {
	platform := currentPlatform()
	binaryPath, _ := exec.LookPath(toolID)
	name := toolNames[toolID]
	if name == "" {
		name = strings.Title(toolID)
	}
	steps := setupCommands[toolID]
	cmds := make([]string, 0, len(steps))
	for _, s := range steps {
		cmds = append(cmds, s.cmd)
	}
	return ToolInfo{
		ID:             toolID,
		Name:           name,
		Installed:      binaryPath != "",
		BinaryPath:     binaryPath,
		Help:           toolHelp[toolID],
		InstallCommand: installCommandFor(toolID),
		Platform:       platform,
		HasSetup:       len(steps) > 0,
		SetupCommands:  cmds,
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
	sort.Slice(items, func(i, j int) bool {
		return strings.ToLower(items[i].Name) < strings.ToLower(items[j].Name)
	})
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
		for _, d := range []string{".local/bin", "bin", "go/bin"} {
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

// ToolSetupResult describes the outcome of a post-install setup for one tool.
type ToolSetupResult struct {
	ToolID    string          `json:"tool_id"`
	Name      string          `json:"name"`
	Installed bool            `json:"installed"`
	Success   bool            `json:"success"`
	Steps     []InstallResult `json:"steps,omitempty"`
	Error     string          `json:"error,omitempty"`
}

// SetupTool installs the tool if needed and runs its configuration steps so
// that it integrates with the supported assistant CLIs.
func SetupTool(toolID string, timeout int) ToolSetupResult {
	if timeout <= 0 {
		timeout = 120
	}
	info := ToolInfoFor(toolID)
	result := ToolSetupResult{ToolID: toolID, Name: info.Name, Installed: info.Installed}

	steps, ok := setupCommands[toolID]
	if !ok {
		result.Error = fmt.Sprintf("no setup available for %s", toolID)
		return result
	}

	if !info.Installed {
		install := InstallTool(toolID, timeout)
		result.Steps = append(result.Steps, install)
		if !install.Success {
			result.Error = fmt.Sprintf("%s is not installed and installation failed: %s", toolID, install.Error)
			return result
		}
		result.Installed = DetectTool(toolID)
	}

	var errs []string
	allOK := true
	for _, step := range steps {
		res := runSetupStep(step.label, step.cmd, timeout)
		result.Steps = append(result.Steps, res)
		if !res.Success {
			allOK = false
			errs = append(errs, fmt.Sprintf("%s: %s", step.label, res.Error))
		}
	}
	result.Success = allOK
	if !allOK {
		result.Error = strings.Join(errs, "; ")
	}
	return result
}

// SetupAllTools runs setup for every setup-capable tool (or the provided IDs).
func SetupAllTools(toolIDs []string, timeout int) []ToolSetupResult {
	if len(toolIDs) == 0 {
		toolIDs = make([]string, 0, len(setupCommands))
		for id := range setupCommands {
			toolIDs = append(toolIDs, id)
		}
		sort.Strings(toolIDs)
	}
	results := make([]ToolSetupResult, 0, len(toolIDs))
	for _, id := range toolIDs {
		results = append(results, SetupTool(id, timeout))
	}
	return results
}

func runSetupStep(label, command string, timeout int) InstallResult {
	res := InstallResult{Command: command}
	_ = label

	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.Command("powershell", "-Command", command)
	} else {
		cmd = exec.Command("/bin/sh", "-c", command)
	}
	cmd.Env = append(os.Environ(), "CI=true", "GIT_TERMINAL_PROMPT=0")

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Start(); err != nil {
		res.Error = err.Error()
		return res
	}

	done := make(chan error, 1)
	go func() {
		done <- cmd.Wait()
	}()

	select {
	case <-time.After(time.Duration(timeout) * time.Second):
		cmd.Process.Kill()
		res.Error = fmt.Sprintf("setup timed out after %ds", timeout)
	case err := <-done:
		res.Stdout = strings.TrimSpace(stdout.String())
		res.Stderr = strings.TrimSpace(stderr.String())
		if err != nil {
			res.ExitCode = cmd.ProcessState.ExitCode()
			msg := res.Stderr
			if msg == "" {
				msg = fmt.Sprintf("exit code %d", res.ExitCode)
			}
			res.Error = msg
			return res
		}
		res.ExitCode = 0
		res.Success = true
	}
	return res
}

package provider

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// CliProviderAdapter runs a CLI command (codex, opencode, etc.) as a provider.
type CliProviderAdapter struct {
	CommandTemplate string
	TimeoutSeconds  int
	TargetRepoDir   string
	timeoutHit      bool
}

func NewCliProviderAdapter(commandTemplate string, timeoutSeconds int, targetRepoDir string) *CliProviderAdapter {
	return &CliProviderAdapter{
		CommandTemplate: strings.TrimSpace(commandTemplate),
		TimeoutSeconds:  timeoutSeconds,
		TargetRepoDir:   targetRepoDir,
	}
}

func (p *CliProviderAdapter) Run(task models.Task, memory models.MemoryContext, prompt string) models.ProviderResult {
	if p.CommandTemplate == "" {
		return models.ProviderResult{
			Status:  "blocked",
			Summary: "CLI provider selected but SUPERVISOR_CLI_COMMAND is empty.",
		}
	}
	p.timeoutHit = false

	// Write prompt to temp file
	promptFile, err := os.CreateTemp("", "prompt-*.md")
	if err != nil {
		return models.ProviderResult{Status: "failed", Summary: fmt.Sprintf("create prompt tempfile: %v", err)}
	}
	if _, err := promptFile.WriteString(prompt); err != nil {
		os.Remove(promptFile.Name())
		return models.ProviderResult{Status: "failed", Summary: fmt.Sprintf("write prompt: %v", err)}
	}
	promptFile.Close()
	defer os.Remove(promptFile.Name())

	// Last-message file (for codex --output-last-message)
	lastMsgFile, err := os.CreateTemp("", "lastmsg-*.txt")
	if err != nil {
		return models.ProviderResult{Status: "failed", Summary: fmt.Sprintf("create lastmsg tempfile: %v", err)}
	}
	lastMsgFile.Close()
	defer os.Remove(lastMsgFile.Name())

	template := pinCliBinary(p.CommandTemplate)
	if !strings.Contains(template, "{prompt_file}") {
		if runtime.GOOS == "windows" {
			template = fmt.Sprintf(`%s "$(type "{prompt_file}")"`, template)
		} else {
			template = fmt.Sprintf(`%s "$(/bin/cat "{prompt_file}")"`, template)
		}
	}

	modelValue := strings.TrimSpace(os.Getenv("AGENT_MODEL"))
	if modelValue == "" {
		modelValue = strings.TrimSpace(os.Getenv("PROVIDER_MODEL"))
	}
	modelArgValue := ""
	if modelValue != "" {
		modelArgValue = "-m " + modelValue
	}

	command := strings.ReplaceAll(template, "{prompt_file}", promptFile.Name())
	command = strings.ReplaceAll(command, "{model_arg}", modelArgValue)
	command = strings.ReplaceAll(command, "{model}", modelValue)

	agentValue := strings.TrimSpace(os.Getenv("AGENT_CLI_AGENT"))
	agentArgValue := ""
	if agentValue != "" {
		agentArgValue = "--agent " + agentValue
	}
	command = strings.ReplaceAll(command, "{agent_arg}", agentArgValue)
	if agentValue != "" && !strings.Contains(template, "{agent_arg}") {
		if strings.EqualFold(strings.TrimSpace(os.Getenv("AGENT_CLI_TOOL")), "opencode") &&
			strings.Contains(command, " run ") && !strings.Contains(command, "--agent ") {
			command = strings.Replace(command, " run ", " run --agent "+agentValue+" ", 1)
		}
	}
	if agentValue == "" {
		command = regexp.MustCompile(`(^|\s)--agent\s+`).ReplaceAllString(command, "${1}")
	}
	if modelValue == "" {
		// Remove dangling -m / --model flags (don't eat the next word)
		command = regexp.MustCompile(`(^|\s)--model\s+`).ReplaceAllString(command, "${1}")
		command = regexp.MustCompile(`(^|\s)-m\s+`).ReplaceAllString(command, "${1}")
	}
	command = regexp.MustCompile(`\s{2,}`).ReplaceAllString(strings.TrimSpace(command), " ")

	// Add --output-last-message for codex if not already present
	if strings.Contains(command, "codex") && !strings.Contains(command, "--output-last-message") && !strings.Contains(command, " -o ") {
		command = fmt.Sprintf(`%s --output-last-message "%s"`, command, lastMsgFile.Name())
	}

	slog.Info("CLI provider command",
		"task", task.Identifier,
		"timeout", p.TimeoutSeconds,
		"cwd", p.TargetRepoDir,
		"command", command)

	env := p.buildEnv(task, memory)

	startTs := time.Now()

	shell, shellArgs := shellCommand(command)
	cmd := exec.Command(shell, shellArgs...)
	cmd.Env = env
	cmd.Dir = p.TargetRepoDir

	var stdoutBuf, stderrBuf bytes.Buffer
	cmd.Stdout = &stdoutBuf
	cmd.Stderr = &stderrBuf

	if err := cmd.Start(); err != nil {
		return models.ProviderResult{Status: "failed", Summary: fmt.Sprintf("start CLI: %v", err)}
	}

	done := make(chan error, 1)
	go func() {
		done <- cmd.Wait()
	}()

	select {
	case <-time.After(time.Duration(p.TimeoutSeconds) * time.Second):
		elapsed := time.Since(startTs)
		terminateProcessGroup(cmd)
		p.timeoutHit = true
		slog.Warn("CLI provider timed out", "task", task.Identifier, "elapsed", elapsed.Round(time.Second))
		return models.ProviderResult{
			Status:  "failed",
			Summary: fmt.Sprintf("CLI provider timed out after %ds", p.TimeoutSeconds),
		}

	case <-done:
		elapsed := time.Since(startTs)
		if !p.timeoutHit {
			terminateProcessGroup(cmd)
		}

		stdoutText := strings.TrimSpace(stdoutBuf.String())
		stderrText := strings.TrimSpace(stderrBuf.String())
		output := stdoutText
		if output == "" {
			output = stderrText
		}

		// Try last-message file (codex)
		if data, readErr := os.ReadFile(lastMsgFile.Name()); readErr == nil {
			if msg := strings.TrimSpace(string(data)); msg != "" {
				output = msg
			}
		}

		stdoutSummary := stdoutText
		if len(stdoutSummary) > 300 {
			stdoutSummary = stdoutSummary[:300]
		}
		slog.Info("CLI provider finished",
			"task", task.Identifier,
			"rc", cmd.ProcessState.ExitCode(),
			"elapsed", elapsed.Round(time.Second),
			"stdout", strings.ReplaceAll(stdoutSummary, "\n", " | "))

		if stderrText != "" {
			stderrSummary := stderrText
			if len(stderrSummary) > 300 {
				stderrSummary = stderrSummary[:300]
			}
			slog.Info("CLI stderr", "task", task.Identifier, "stderr", strings.ReplaceAll(stderrSummary, "\n", " | "))
		}

		runMeta := extractRunMeta(stdoutText + "\n" + stderrText)
		combinedOut := stdoutText + "\n" + stderrText

		if parsed := tryParseJSON(output); parsed != nil {
			status := "completed"
			if cmd.ProcessState.ExitCode() != 0 {
				status = "failed"
			}
			summary := getJSONString(parsed, "summary")
			if summary == "" {
				summary = getJSONString(parsed, "message")
			}
			if summary == "" {
				summary = "CLI provider returned empty summary."
			}
			if status == "failed" {
				if reason := DetectQuotaError(combinedOut); reason != "" {
					status = "blocked"
					summary = fmt.Sprintf("CLI blocked: %s. Summary: %s", reason, summary)
				}
			}
			return models.ProviderResult{
				Status:    status,
				Summary:   summary,
				RawOutput: output,
				RunMeta:   runMeta,
				Payload:   parsed,
			}
		}

		status := "completed"
		if cmd.ProcessState.ExitCode() != 0 {
			status = "failed"
		}
		summary := output
		if len(summary) > 700 {
			summary = summary[:700]
		}
		if summary == "" {
			summary = "CLI command finished with no output."
		}
		if status == "failed" {
			if reason := DetectQuotaError(combinedOut); reason != "" {
				status = "blocked"
				summary = fmt.Sprintf("CLI blocked: %s. Output: %s", reason, summary)
			}
		}
		return models.ProviderResult{
			Status:    status,
			Summary:   summary,
			RawOutput: output,
			RunMeta:   runMeta,
		}
	}
}

func (p *CliProviderAdapter) PreflightCheck() models.ProviderResult {
	if p.CommandTemplate == "" {
		return models.ProviderResult{
			Status:  "blocked",
			Summary: "CLI provider selected but command template is empty.",
		}
	}
	dummyTask := models.Task{
		ID: "preflight-check", Identifier: "PREFLIGHT",
		Title: "Pre-flight Health Check", Description: "Pre-flight verification of CLI LLM provider.",
		Priority: 1, StateName: "Preflight",
	}
	dummyCtx := models.MemoryContext{TaskID: "preflight-check"}
	return p.Run(dummyTask, dummyCtx, "Write 'OK' and nothing else. This is a preflight check.")
}

func (p *CliProviderAdapter) buildEnv(task models.Task, memory models.MemoryContext) []string {
	env := os.Environ()

	extraPaths := []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"}
	home, _ := os.UserHomeDir()
	if home != "" {
		extraPaths = append(extraPaths,
			filepath.Join(home, ".local/bin"),
			filepath.Join(home, "bin"))
	}

	seen := map[string]bool{}
	var pathEntries []string
	for _, p := range extraPaths {
		if _, err := os.Stat(p); err == nil && !seen[p] {
			pathEntries = append(pathEntries, p)
			seen[p] = true
		}
	}
	for _, e := range env {
		if strings.HasPrefix(e, "PATH=") {
			parts := strings.Split(e[len("PATH="):], string(filepath.ListSeparator))
			for _, p := range parts {
				if !seen[p] {
					pathEntries = append(pathEntries, p)
					seen[p] = true
				}
			}
		}
	}

	var filtered []string
	for _, e := range env {
		if !strings.HasPrefix(e, "PATH=") {
			filtered = append(filtered, e)
		}
	}
	filtered = append(filtered, "PATH="+strings.Join(pathEntries, string(filepath.ListSeparator)))
	filtered = append(filtered, envVarsFromTask(task, memory)...)
	return filtered
}

func envVarsFromTask(task models.Task, memory models.MemoryContext) []string {
	taskJSON, _ := json.Marshal(task)
	memoryJSON, _ := json.Marshal(map[string]any{
		"task_id":         memory.TaskID,
		"recent_events":   memory.RecentEvents,
		"recent_handoffs": memory.RecentHandoffs,
	})
	return []string{
		"SUPERVISOR_TASK_JSON=" + string(taskJSON),
		"SUPERVISOR_MEMORY_JSON=" + string(memoryJSON),
	}
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

func shellCommand(command string) (string, []string) {
	if runtime.GOOS == "windows" {
		return "cmd", []string{"/c", command}
	}
	return "/bin/sh", []string{"-lc", command}
}

func pinCliBinary(template string) string {
	t := strings.TrimSpace(template)
	if t == "" {
		return t
	}
	re := regexp.MustCompile(`^(codex|opencode|claude|gemini|copilot)(\s|$)`)
	if m := re.FindString(t); m != "" {
		if p, lookErr := exec.LookPath(m); lookErr == nil {
			return re.ReplaceAllString(t, `"`+p+`"`)
		}
	}
	return t
}

func tryParseJSON(output string) map[string]any {
	if output == "" {
		return nil
	}
	var parsed map[string]any
	if err := json.Unmarshal([]byte(output), &parsed); err == nil {
		return parsed
	}
	re := regexp.MustCompile(`\{[\s\S]*\}`)
	if m := re.FindString(output); m != "" {
		if err := json.Unmarshal([]byte(m), &parsed); err == nil {
			return parsed
		}
	}
	return nil
}

func getJSONString(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	v, _ := m[key].(string)
	return v
}

var runMetaPatterns = map[string]*regexp.Regexp{
	"session_id":        regexp.MustCompile(`(?i)session id:\s*([^\n\r]+)`),
	"workdir":           regexp.MustCompile(`(?i)workdir:\s*([^\n\r]+)`),
	"model":             regexp.MustCompile(`(?i)model:\s*([^\n\r]+)`),
	"provider":          regexp.MustCompile(`(?i)provider:\s*([^\n\r]+)`),
	"approval":          regexp.MustCompile(`(?i)approval:\s*([^\n\r]+)`),
	"sandbox":           regexp.MustCompile(`(?i)sandbox:\s*([^\n\r]+)`),
	"reasoning_effort":  regexp.MustCompile(`(?i)reasoning effort:\s*([^\n\r]+)`),
	"prompt_tokens":     regexp.MustCompile(`(?i)(?:prompt|input)[ _]tokens:\s*(\d+)`),
	"completion_tokens": regexp.MustCompile(`(?i)(?:completion|output)[ _]tokens:\s*(\d+)`),
	"total_tokens":      regexp.MustCompile(`(?i)total[ _]tokens:\s*(\d+)`),
}

func extractRunMeta(text string) map[string]any {
	meta := make(map[string]any)
	if text == "" {
		return meta
	}
	for key, re := range runMetaPatterns {
		if m := re.FindStringSubmatch(text); len(m) > 1 {
			valStr := strings.TrimSpace(m[1])
			if strings.HasSuffix(key, "tokens") {
				if valInt, err := strconv.Atoi(valStr); err == nil {
					meta[key] = valInt
					continue
				}
			}
			meta[key] = valStr
		}
	}
	if _, hasTotal := meta["total_tokens"]; !hasTotal {
		pt, ok1 := meta["prompt_tokens"].(int)
		ct, ok2 := meta["completion_tokens"].(int)
		if ok1 && ok2 {
			meta["total_tokens"] = pt + ct
		}
	}
	return meta
}

var _ ProviderAdapter = (*CliProviderAdapter)(nil)

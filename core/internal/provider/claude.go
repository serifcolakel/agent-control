package provider

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// ClaudeProviderAdapter runs the Claude CLI as a provider.
type ClaudeProviderAdapter struct {
	Model                      string
	TimeoutSeconds             int
	DangerouslySkipPermissions bool
	TargetRepoDir              string
	ExtraArgs                  []string
	claudeBin                  string
}

func NewClaudeProviderAdapter(model string, timeoutSeconds int, targetRepoDir string) *ClaudeProviderAdapter {
	bin := os.Getenv("AGENT_BIN")
	if bin == "" {
		bin = os.Getenv("CLAUDE_BIN")
	}
	if bin == "" {
		bin = "claude"
	}
	return &ClaudeProviderAdapter{
		Model:                      model,
		TimeoutSeconds:             timeoutSeconds,
		DangerouslySkipPermissions: true,
		TargetRepoDir:              targetRepoDir,
		claudeBin:                  bin,
	}
}

func (p *ClaudeProviderAdapter) Run(task models.Task, memory models.MemoryContext, prompt string) models.ProviderResult {
	cmdArgs := p.buildCommand()
	env := p.buildEnv(task, memory)

	slog.Info("Claude provider starting", "task", task.Identifier, "model", p.Model)
	startTs := time.Now()

	var stdoutBuf, stderrBuf bytes.Buffer
	cmd := exec.Command(cmdArgs[0], cmdArgs[1:]...)
	cmd.Stdin = strings.NewReader(prompt)
	cmd.Stdout = &stdoutBuf
	cmd.Stderr = &stderrBuf
	cmd.Env = env
	cmd.Dir = p.TargetRepoDir

	err := cmd.Run()
	elapsed := time.Since(startTs)

	output := strings.TrimSpace(stdoutBuf.String())
	stderr := strings.TrimSpace(stderrBuf.String())

	slog.Info("Claude provider finished",
		"task", task.Identifier,
		"rc", cmd.ProcessState.ExitCode(),
		"elapsed", elapsed.Round(time.Second))

	if output != "" {
		clipped := output
		if len(clipped) > 1200 {
			clipped = clipped[:1200]
		}
		slog.Info("Claude stdout", "task", task.Identifier, "stdout", clipped)
	}
	if stderr != "" {
		clipped := stderr
		if len(clipped) > 600 {
			clipped = clipped[:600]
		}
		slog.Info("Claude stderr", "task", task.Identifier, "stderr", clipped)
	}

	combinedOut := output + "\n" + stderr

	if err != nil {
		if exitErr, ok := err.(*exec.ExitError); ok {
			// Non-zero exit is handled below
			_ = exitErr
		} else {
			return models.ProviderResult{
				Status:  "blocked",
				Summary: fmt.Sprintf("Claude binary not found at '%s'. Set CLAUDE_BIN env var.", p.claudeBin),
			}
		}
	}

	if parsed := p.parseOutput(output); parsed != nil {
		status := "completed"
		if cmd.ProcessState.ExitCode() != 0 {
			status = "failed"
		}
		summary := getJSONString(parsed, "summary")
		if summary == "" {
			summary = getJSONString(parsed, "message")
		}
		if summary == "" {
			summary = output
			if len(summary) > 700 {
				summary = summary[:700]
			}
		}
		if status == "failed" {
			if reason := DetectQuotaError(combinedOut); reason != "" {
				status = "blocked"
				summary = fmt.Sprintf("Claude blocked: %s. Summary: %s", reason, summary)
			}
		}
		return models.ProviderResult{
			Status:    status,
			Summary:   summary,
			RawOutput: output,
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
		summary = stderr
		if len(summary) > 700 {
			summary = summary[:700]
		}
	}
	if summary == "" {
		summary = "Claude returned no output."
	}
	if status == "failed" {
		if reason := DetectQuotaError(combinedOut); reason != "" {
			status = "blocked"
			summary = fmt.Sprintf("Claude blocked: %s. Output: %s", reason, summary)
		}
	}
	rawOutput := output
	if rawOutput == "" {
		rawOutput = stderr
	}
	return models.ProviderResult{
		Status:    status,
		Summary:   summary,
		RawOutput: rawOutput,
	}
}

func (p *ClaudeProviderAdapter) PreflightCheck() models.ProviderResult {
	if _, err := exec.LookPath(p.claudeBin); err != nil {
		return models.ProviderResult{
			Status:  "blocked",
			Summary: fmt.Sprintf("Claude binary not found at '%s'. Install it or set CLAUDE_BIN.", p.claudeBin),
		}
	}
	dummyTask := models.Task{
		ID: "preflight-check", Identifier: "PREFLIGHT",
		Title: "Pre-flight Health Check", Description: "Pre-flight verification of Claude LLM provider.",
		Priority: 1, StateName: "Preflight",
	}
	dummyCtx := models.MemoryContext{TaskID: "preflight-check"}
	return p.Run(dummyTask, dummyCtx, "Write 'OK' and nothing else. This is a preflight check.")
}

func (p *ClaudeProviderAdapter) buildCommand() []string {
	args := []string{
		p.claudeBin, "--print", "--output-format", "json",
		"--model", p.Model,
	}
	if p.DangerouslySkipPermissions {
		args = append(args, "--dangerously-skip-permissions")
	}
	args = append(args, p.ExtraArgs...)
	return args
}

func (p *ClaudeProviderAdapter) buildEnv(task models.Task, memory models.MemoryContext) []string {
	env := os.Environ()
	env = append(env, envVarsFromTask(task, memory)...)
	return env
}

func (p *ClaudeProviderAdapter) parseOutput(output string) map[string]any {
	if output == "" {
		return nil
	}

	var wrapper map[string]any
	if err := json.Unmarshal([]byte(output), &wrapper); err == nil {
		if result, ok := wrapper["result"]; ok {
			if m, ok := result.(map[string]any); ok {
				return m
			}
		}
		if result, ok := wrapper["output_text"]; ok {
			if m, ok := result.(map[string]any); ok {
				return m
			}
			if s, ok := result.(string); ok && s != "" {
				var inner map[string]any
				if json.Unmarshal([]byte(s), &inner) == nil {
					return inner
				}
			}
		}
		return wrapper
	}

	re := regexp.MustCompile(`\{[\s\S]*?\}`)
	for _, m := range re.FindAllString(output, -1) {
		var candidate map[string]any
		if json.Unmarshal([]byte(m), &candidate) == nil {
			return candidate
		}
	}
	return nil
}

var _ ProviderAdapter = (*ClaudeProviderAdapter)(nil)

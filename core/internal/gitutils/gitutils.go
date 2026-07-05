package gitutils

import (
	"bytes"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const gitTimeout = 60

func runGit(args []string, cwd string) (string, string, int) {
	cmd := exec.Command("git", args...)
	if cwd != "" {
		cmd.Dir = cwd
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		return strings.TrimSpace(stdout.String()), strings.TrimSpace(stderr.String()), cmd.ProcessState.ExitCode()
	}
	return strings.TrimSpace(stdout.String()), strings.TrimSpace(stderr.String()), 0
}

func runGitSimple(args []string, cwd string) string {
	out, _, _ := runGit(args, cwd)
	return out
}

// CurrentBranch returns the current git branch name.
func CurrentBranch(repoDir string) string {
	b := runGitSimple([]string{"rev-parse", "--abbrev-ref", "HEAD"}, repoDir)
	if b == "" {
		return "HEAD"
	}
	return b
}

// CreateBranch checks out or creates a branch '{agentID}/{taskID}'.
func CreateBranch(agentID, taskID, repoDir string) string {
	branch := fmt.Sprintf("%s/%s", agentID, strings.ReplaceAll(strings.ToLower(taskID), " ", "-"))
	existing := runGitSimple([]string{"branch", "--list", branch}, repoDir)

	if existing != "" {
		runGitSimple([]string{"checkout", branch}, repoDir)
		slog.Info("checked out existing branch", "branch", branch)
	} else {
		out, stderr, rc := runGit([]string{"checkout", "-b", branch}, repoDir)
		if rc != 0 {
			slog.Error("failed to create branch", "branch", branch, "stderr", stderr, "stdout", out)
			return CurrentBranch(repoDir)
		}
		slog.Info("created and checked out branch", "branch", branch)
	}
	return branch
}

// CommitAll stages all changes and commits. Returns true if a commit was made.
func CommitAll(message, repoDir string) bool {
	runGitSimple([]string{"add", "--update"}, repoDir)
	status := runGitSimple([]string{"status", "--porcelain"}, repoDir)
	if status == "" {
		return false
	}
	_, stderr, rc := runGit([]string{"commit", "-m", message}, repoDir)
	if rc != 0 {
		slog.Error("commit failed", "stderr", stderr)
		return false
	}
	return true
}

// PushBranch pushes the current branch to origin.
func PushBranch(branch, repoDir string) bool {
	_, stderr, rc := runGit([]string{"push", "--set-upstream", "origin", branch}, repoDir)
	if rc != 0 {
		slog.Error("push failed", "stderr", stderr)
		return false
	}
	return true
}

// CloneResult holds the result of a clone operation.
type CloneResult struct {
	OK           bool   `json:"ok"`
	Error        string `json:"error,omitempty"`
	ResolvedPath string `json:"resolved_path,omitempty"`
}

// CloneAndCheckoutRepo clones a repository and checks out a branch.
func CloneAndCheckoutRepo(repoURL, branch, targetDir string) CloneResult {
	target := filepath.Clean(targetDir)
	if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
		return CloneResult{OK: false, Error: fmt.Sprintf("mkdir: %v", err)}
	}

	gitDir := filepath.Join(target, ".git")
	if info, err := os.Stat(gitDir); err == nil && info.IsDir() {
		slog.Info("target already has .git, fetching", "dir", targetDir)
		_, stderr, rc := runGit([]string{"fetch", "origin"}, target)
		if rc != 0 {
			return CloneResult{OK: false, Error: fmt.Sprintf("fetch failed: %s", stderr)}
		}
	} else {
		slog.Info("cloning repo", "url", repoURL, "target", targetDir)
		_, stderr, rc := runGit([]string{"clone", "--recursive", repoURL, target}, "")
		if rc != 0 {
			return CloneResult{OK: false, Error: fmt.Sprintf("clone failed: %s", stderr)}
		}
	}

	// Checkout branch
	_, stderr, rc := runGit([]string{"checkout", branch}, target)
	if rc != 0 {
		_, stderr2, rc2 := runGit([]string{"checkout", "-b", branch, "origin/" + branch}, target)
		if rc2 != 0 {
			return CloneResult{OK: false, Error: fmt.Sprintf("checkout failed: %s / %s", stderr, stderr2)}
		}
	}

	runGitSimple([]string{"pull", "origin", branch}, target)

	resolved, _ := filepath.Abs(target)
	return CloneResult{OK: true, ResolvedPath: resolved}
}

// GetRemoteURL returns the remote origin URL.
func GetRemoteURL(repoDir string) string {
	return runGitSimple([]string{"config", "--get", "remote.origin.url"}, repoDir)
}

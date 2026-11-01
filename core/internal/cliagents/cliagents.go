package cliagents

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Agent is a global (user-level) agent definition for a supported CLI.
type Agent struct {
	Name         string `json:"name"`
	Description  string `json:"description"`
	Tool         string `json:"tool"`
	Content      string `json:"content"`
	Model        string `json:"model,omitempty"`
	Mode         string `json:"mode,omitempty"`
	Path         string `json:"path,omitempty"`
	OriginalName string `json:"original_name,omitempty"`
}

var SupportedTools = []string{"opencode", "claude", "codex", "gemini", "copilot"}

var namePattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]*$`)

func Supported(tool string) bool {
	for _, t := range SupportedTools {
		if t == tool {
			return true
		}
	}
	return false
}

func homeDir() string {
	h, _ := os.UserHomeDir()
	return h
}

// Dir returns the global agent directory for a CLI.
func Dir(tool string) string {
	home := homeDir()
	switch tool {
	case "opencode":
		if xdg := os.Getenv("XDG_CONFIG_HOME"); xdg != "" {
			return filepath.Join(xdg, "opencode", "agents")
		}
		return filepath.Join(home, ".config", "opencode", "agents")
	case "claude":
		return filepath.Join(home, ".claude", "agents")
	case "codex":
		if ch := os.Getenv("CODEX_HOME"); ch != "" {
			return filepath.Join(ch, "agents")
		}
		return filepath.Join(home, ".codex", "agents")
	case "gemini":
		return filepath.Join(home, ".gemini", "agents")
	case "copilot":
		return filepath.Join(home, ".copilot", "agents")
	}
	return ""
}

func extension(tool string) string {
	if tool == "codex" {
		return ".toml"
	}
	return ".md"
}

func ValidName(name string) error {
	if !namePattern.MatchString(name) {
		return fmt.Errorf("invalid agent name %q: use letters, numbers, dot, dash or underscore", name)
	}
	return nil
}

// Render builds the native file contents for the target CLI.
func Render(a Agent) string {
	if a.Tool == "codex" {
		return fmt.Sprintf("name = %q\ndescription = %q\ndeveloper_instructions = %q\n",
			a.Name, a.Description, a.Content)
	}

	var b strings.Builder
	b.WriteString("---\n")
	switch a.Tool {
	case "gemini":
		b.WriteString("name: " + yamlString(a.Name) + "\n")
		b.WriteString("description: " + yamlString(a.Description) + "\n")
		b.WriteString("kind: local\n")
		if a.Model != "" {
			b.WriteString("model: " + yamlString(a.Model) + "\n")
		}
	case "claude", "copilot":
		b.WriteString("name: " + yamlString(a.Name) + "\n")
		b.WriteString("description: " + yamlString(a.Description) + "\n")
		if a.Model != "" {
			b.WriteString("model: " + yamlString(a.Model) + "\n")
		}
	default: // opencode
		b.WriteString("description: " + yamlString(a.Description) + "\n")
		mode := a.Mode
		if mode == "" {
			mode = "primary"
		}
		b.WriteString("mode: " + yamlString(mode) + "\n")
		if a.Model != "" {
			b.WriteString("model: " + yamlString(a.Model) + "\n")
		}
	}
	b.WriteString("---\n\n")
	b.WriteString(strings.TrimRight(a.Content, "\n"))
	b.WriteString("\n")
	return b.String()
}

// yamlString always emits a double-quoted YAML scalar so values that look like
// numbers, booleans or contain special characters stay strings (e.g. "123123").
func yamlString(s string) string {
	return strconv.Quote(s)
}

// Save writes (or updates) a global agent for the given tool.
func Save(a Agent) (Agent, error) {
	if !Supported(a.Tool) {
		return Agent{}, fmt.Errorf("unsupported CLI tool %q", a.Tool)
	}
	original := strings.TrimSpace(a.OriginalName)
	a.Name = normalizeName(a.Name)
	if err := ValidName(a.Name); err != nil {
		return Agent{}, err
	}
	if strings.TrimSpace(a.Description) == "" {
		return Agent{}, fmt.Errorf("description is required")
	}
	if strings.TrimSpace(a.Content) == "" {
		return Agent{}, fmt.Errorf("agent instructions (content) is required")
	}

	dir := Dir(a.Tool)
	if dir == "" {
		return Agent{}, fmt.Errorf("cannot resolve agent directory for %q", a.Tool)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Agent{}, err
	}

	path := filepath.Join(dir, a.Name+extension(a.Tool))
	if err := os.WriteFile(path, []byte(Render(a)), 0o644); err != nil {
		return Agent{}, err
	}
	if original != "" && original != a.Name {
		oldPath := filepath.Join(dir, original+extension(a.Tool))
		if oldPath != path {
			_ = os.Remove(oldPath)
		}
	}
	a.Path = path
	return a, nil
}

// normalizeName turns user input into a CLI-safe agent name.
func normalizeName(name string) string {
	name = strings.TrimSpace(name)
	name = strings.ToLower(name)
	var b strings.Builder
	lastDash := false
	for _, r := range name {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '.', r == '_':
			b.WriteRune(r)
			lastDash = false
		case r == ' ' || r == '-' || r == '/' || r == '\\':
			if !lastDash && b.Len() > 0 {
				b.WriteByte('-')
				lastDash = true
			}
		}
	}
	return strings.Trim(b.String(), "-.")
}

// Delete removes a global agent definition.
func Delete(tool, name string) error {
	if !Supported(tool) {
		return fmt.Errorf("unsupported CLI tool %q", tool)
	}
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsAny(name, `/\`) || strings.Contains(name, "..") {
		return fmt.Errorf("invalid agent name %q", name)
	}
	path := filepath.Join(Dir(tool), name+extension(tool))
	if err := os.Remove(path); err != nil {
		if os.IsNotExist(err) {
			return fmt.Errorf("agent %q not found for %s", name, tool)
		}
		return err
	}
	return nil
}

// List reads the global agents for a tool.
func List(tool string) ([]Agent, error) {
	if !Supported(tool) {
		return nil, fmt.Errorf("unsupported CLI tool %q", tool)
	}
	dir := Dir(tool)
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return []Agent{}, nil
		}
		return nil, err
	}

	ext := extension(tool)
	agents := make([]Agent, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ext) || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		name := strings.TrimSuffix(e.Name(), ext)
		path := filepath.Join(dir, e.Name())
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		agents = append(agents, parse(tool, name, path, string(data)))
	}
	sort.Slice(agents, func(i, j int) bool {
		return strings.ToLower(agents[i].Name) < strings.ToLower(agents[j].Name)
	})
	return agents, nil
}

func parse(tool, name, path, raw string) Agent {
	a := Agent{Name: name, Tool: tool, Path: path}

	if tool == "codex" {
		for _, line := range strings.Split(raw, "\n") {
			line = strings.TrimSpace(line)
			switch {
			case strings.HasPrefix(line, "description"):
				a.Description = tomlValue(line)
			case strings.HasPrefix(line, "developer_instructions"):
				a.Content = tomlValue(line)
			case strings.HasPrefix(line, "model"):
				a.Model = tomlValue(line)
			}
		}
		return a
	}

	body := raw
	if strings.HasPrefix(raw, "---") {
		parts := strings.SplitN(raw, "---", 3)
		if len(parts) >= 3 {
			front := parts[1]
			body = strings.TrimSpace(parts[2])
			for _, line := range strings.Split(front, "\n") {
				line = strings.TrimSpace(line)
				if strings.HasPrefix(line, "description:") {
					a.Description = unquote(strings.TrimSpace(strings.TrimPrefix(line, "description:")))
				} else if strings.HasPrefix(line, "model:") {
					a.Model = unquote(strings.TrimSpace(strings.TrimPrefix(line, "model:")))
				} else if strings.HasPrefix(line, "mode:") {
					a.Mode = unquote(strings.TrimSpace(strings.TrimPrefix(line, "mode:")))
				}
			}
		}
	}
	a.Content = body
	return a
}

func tomlValue(line string) string {
	idx := strings.Index(line, "=")
	if idx < 0 {
		return ""
	}
	v := strings.TrimSpace(line[idx+1:])
	return unquote(v)
}

func unquote(v string) string {
	if unquoted, err := strconv.Unquote(v); err == nil {
		return unquoted
	}
	return strings.Trim(v, `"'`)
}

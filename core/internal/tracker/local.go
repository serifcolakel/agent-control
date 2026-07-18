package tracker

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// LocalTrackerAdapter manages task files on disk in todo/in-progress/done/blocked directories.
type LocalTrackerAdapter struct {
	TasksDir   string
	States     map[string]any
	todoDir    string
	inProgDir  string
	doneDir    string
	blockedDir string
}

func NewLocalTrackerAdapter(tasksDir string, states map[string]any) *LocalTrackerAdapter {
	t := &LocalTrackerAdapter{
		TasksDir:   tasksDir,
		States:     states,
		todoDir:    filepath.Join(tasksDir, "todo"),
		inProgDir:  filepath.Join(tasksDir, "in-progress"),
		doneDir:    filepath.Join(tasksDir, "done"),
		blockedDir: filepath.Join(tasksDir, "blocked"),
	}
	t.ensureDirs()
	return t
}

func (t *LocalTrackerAdapter) ensureDirs() {
	for _, d := range []string{t.todoDir, t.inProgDir, t.doneDir, t.blockedDir} {
		os.MkdirAll(d, 0755)
	}
}

func (t *LocalTrackerAdapter) FetchReadyTasks(limit int) ([]models.Task, error) {
	t.ensureDirs()
	if limit <= 0 {
		limit = 20
	}

	entries, err := os.ReadDir(t.todoDir)
	if err != nil {
		return nil, fmt.Errorf("read todo dir %s: %w", t.todoDir, err)
	}

	var tasks []models.Task
	count := 0
	for _, e := range entries {
		if count >= limit {
			break
		}
		if e.IsDir() || filepath.Ext(e.Name()) != ".md" {
			continue
		}
		ident := strings.TrimSuffix(e.Name(), ".md")
		title := strings.ReplaceAll(ident, "-", " ")

		content, err := os.ReadFile(filepath.Join(t.todoDir, e.Name()))
		if err != nil {
			slog.Warn("failed to read task file", "file", e.Name(), "error", err)
			content = []byte{}
		}

		fm, description := parseFrontmatter(string(content))
		taskTitle := fm["title"]
		if taskTitle == "" {
			taskTitle = fm["Title"]
		}
		if taskTitle == "" {
			taskTitle = title
		}
		taskID := fm["id"]
		if taskID == "" {
			taskID = fm["ID"]
		}
		if taskID == "" {
			taskID = ident
		}

		tasks = append(tasks, models.Task{
			ID:          filepath.Join(t.todoDir, e.Name()),
			Identifier:  taskID,
			Title:       taskTitle,
			Description: description,
			Priority:    count + 1,
			StateName:   "Todo",
			URL:         filepath.Join(t.todoDir, e.Name()),
		})
		count++
	}
	return tasks, nil
}

func (t *LocalTrackerAdapter) MoveToInProgress(task models.Task) error {
	src := task.ID
	if _, err := os.Stat(src); err != nil {
		return nil
	}
	dest := filepath.Join(t.inProgDir, filepath.Base(src))
	if err := os.Rename(src, dest); err != nil {
		return fmt.Errorf("move to in-progress: %w", err)
	}
	return nil
}

func (t *LocalTrackerAdapter) PublishHandoff(task models.Task, result models.ProviderResult) error {
	p := task.ID
	if _, err := os.Stat(p); err != nil {
		return nil
	}
	body := strings.TrimSpace(result.RawOutput)
	if body == "" {
		body = strings.TrimSpace(result.Summary)
	}
	if body == "" {
		return nil
	}
	f, err := os.OpenFile(p, os.O_APPEND|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.WriteString(fmt.Sprintf("\n\n---\n%s\n", body))
	return err
}

func (t *LocalTrackerAdapter) MoveAfterResult(task models.Task, result models.ProviderResult) error {
	p := task.ID
	if _, err := os.Stat(p); err != nil {
		return nil
	}

	var targetName string
	switch result.Status {
	case "success", "completed":
		targetName = "done"
	case "blocked":
		targetName = "blocked"
	default:
		if t.States != nil {
			if ns, ok := t.States["next_state"].(string); ok && ns != "" {
				targetName = strings.TrimSpace(strings.ToLower(ns))
			}
		}
		if targetName == "" {
			targetName = "done"
		}
	}

	destDir := map[string]string{
		"todo":        t.todoDir,
		"in-progress": t.inProgDir,
		"done":        t.doneDir,
		"blocked":     t.blockedDir,
	}[targetName]
	if destDir == "" {
		destDir = t.doneDir
	}

	dest := filepath.Join(destDir, filepath.Base(p))
	return os.Rename(p, dest)
}

var _ TrackerAdapter = (*LocalTrackerAdapter)(nil)

// ---------------------------------------------------------------------------
// frontmatter parser
// ---------------------------------------------------------------------------

func parseFrontmatter(content string) (map[string]string, string) {
	if !strings.HasPrefix(content, "---") {
		return nil, content
	}
	end := strings.Index(content[3:], "---")
	if end == -1 {
		return nil, content
	}
	end += 3 // adjust for the offset
	raw := strings.TrimSpace(content[3:end])
	body := strings.TrimSpace(content[end+3:])

	fm := make(map[string]string)
	for _, line := range strings.Split(raw, "\n") {
		if idx := strings.IndexByte(line, ':'); idx > 0 {
			key := strings.TrimSpace(line[:idx])
			val := strings.TrimSpace(line[idx+1:])
			fm[key] = val
		}
	}
	return fm, body
}

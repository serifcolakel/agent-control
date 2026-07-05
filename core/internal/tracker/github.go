package tracker

import (
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// GitHubTrackerAdapter fetches and updates GitHub issues as tasks.
type GitHubTrackerAdapter struct {
	Repo    string
	Token   string
	States  map[string]any
	apiBase string
	client  *http.Client
	headers map[string]string
}

func NewGitHubTrackerAdapter(repo, token string, states map[string]any) *GitHubTrackerAdapter {
	repo = strings.Trim(repo, "/")
	h := map[string]string{
		"Accept":               "application/vnd.github+json",
		"X-GitHub-Api-Version": "2022-11-28",
		"User-Agent":           "agent-control/0.1",
	}
	if token != "" {
		h["Authorization"] = "Bearer " + token
	}
	return &GitHubTrackerAdapter{
		Repo:    repo,
		Token:   token,
		States:  states,
		apiBase: "https://api.github.com",
		client:  &http.Client{},
		headers: h,
	}
}

func (t *GitHubTrackerAdapter) request(method, path string, payload any) (any, error) {
	url := t.apiBase + path
	var body io.Reader
	if payload != nil {
		data, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		body = strings.NewReader(string(data))
	}

	req, err := http.NewRequest(method, url, body)
	if err != nil {
		return nil, err
	}
	for k, v := range t.headers {
		req.Header.Set(k, v)
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := t.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	if len(respBody) == 0 {
		return map[string]any{}, nil
	}

	var result any
	if err := json.Unmarshal(respBody, &result); err != nil {
		return nil, err
	}
	return result, nil
}

func (t *GitHubTrackerAdapter) FetchReadyTasks(limit int) ([]models.Task, error) {
	if limit <= 0 {
		limit = 20
	}
	raw, err := t.request("GET", fmt.Sprintf("/repos/%s/issues?state=open&per_page=%d&sort=created&direction=asc", t.Repo, limit), nil)
	if err != nil {
		slog.Warn("GitHub tracker: failed to fetch issues", "repo", t.Repo, "error", err)
		return nil, nil
	}

	issues, ok := raw.([]any)
	if !ok {
		return nil, nil
	}

	var tasks []models.Task
	for _, item := range issues {
		issue, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if _, isPR := issue["pull_request"]; isPR {
			continue
		}
		number := intFromAny(issue["number"])
		if number == 0 {
			continue
		}
		title, _ := issue["title"].(string)
		body, _ := issue["body"].(string)
		htmlURL, _ := issue["html_url"].(string)
		nodeID, _ := issue["node_id"].(string)

		var labels []string
		if ls, ok := issue["labels"].([]any); ok {
			for _, l := range ls {
				if lm, ok := l.(map[string]any); ok {
					if name, ok := lm["name"].(string); ok {
						labels = append(labels, name)
					}
				}
			}
		}

		tasks = append(tasks, models.Task{
			ID:          fmt.Sprintf("%d", number),
			Identifier:  fmt.Sprintf("%s#%d", t.Repo, number),
			Title:       title,
			Description: body,
			Priority:    number,
			StateName:   "open",
			URL:         htmlURL,
			Labels:      labels,
			Metadata: map[string]any{
				"number":  number,
				"node_id": nodeID,
			},
		})
	}
	return tasks, nil
}

func (t *GitHubTrackerAdapter) MoveToInProgress(task models.Task) error {
	return nil
}

func (t *GitHubTrackerAdapter) PublishHandoff(task models.Task, result models.ProviderResult) error {
	body := strings.TrimSpace(result.RawOutput)
	if body == "" {
		body = strings.TrimSpace(result.Summary)
	}
	if body == "" {
		return nil
	}
	number, _ := task.Metadata["number"].(float64)
	if number == 0 {
		return nil
	}
	if len(body) > 5000 {
		body = body[:5000]
	}
	_, err := t.request("POST",
		fmt.Sprintf("/repos/%s/issues/%d/comments", t.Repo, int(number)),
		map[string]string{"body": fmt.Sprintf("**Agent handoff**\n\n%s", body)})
	if err != nil {
		slog.Warn("GitHub tracker: failed to post handoff comment", "error", err)
	}
	return nil
}

func (t *GitHubTrackerAdapter) MoveAfterResult(task models.Task, result models.ProviderResult) error {
	number, _ := task.Metadata["number"].(float64)
	if number == 0 {
		return nil
	}

	if result.Status == "success" || result.Status == "completed" {
		_, err := t.request("PATCH",
			fmt.Sprintf("/repos/%s/issues/%d", t.Repo, int(number)),
			map[string]string{"state": "closed"})
		if err != nil {
			slog.Warn("GitHub tracker: failed to close issue", "number", int(number), "error", err)
		}
		return nil
	}

	body := strings.TrimSpace(result.Summary)
	if body == "" {
		body = strings.TrimSpace(result.RawOutput)
	}
	if body == "" {
		return nil
	}
	if len(body) > 5000 {
		body = body[:5000]
	}
	_, err := t.request("POST",
		fmt.Sprintf("/repos/%s/issues/%d/comments", t.Repo, int(number)),
		map[string]string{"body": fmt.Sprintf("**Agent result: %s**\n\n%s", result.Status, body)})
	if err != nil {
		slog.Warn("GitHub tracker: failed to post result comment", "error", err)
	}
	return nil
}

var _ TrackerAdapter = (*GitHubTrackerAdapter)(nil)

func intFromAny(v any) int {
	switch x := v.(type) {
	case float64:
		return int(x)
	case int:
		return x
	default:
		return 0
	}
}

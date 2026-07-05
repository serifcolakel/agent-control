package office

import "github.com/serifcolakel/agent-control/core/internal/config"

// DashboardAgent represents an agent row in the Office dashboard.
type DashboardAgent struct {
	ID        string         `json:"id"`
	Role      string         `json:"role"`
	Emoji     string         `json:"emoji"`
	Color     string         `json:"color"`
	LogPath   string         `json:"log"`
	DBPath    string         `json:"db"`
	LockPath  string         `json:"lock"`
	PlistPath string         `json:"plist"`
	Label     string         `json:"label"`
	Rooms     map[string]any `json:"rooms"`
	Command   []string       `json:"command"`
	Runtime   map[string]any `json:"runtime"`
}

// DashboardAgents loads all agents from the registry into dashboard format.
func DashboardAgents(registryPath string) []DashboardAgent {
	configs, err := config.LoadRegistry(registryPath)
	if err != nil || len(configs) == 0 {
		return nil
	}

	agents := make([]DashboardAgent, 0, len(configs))
	for _, cfg := range configs {
		agents = append(agents, DashboardAgent{
			ID:        cfg.ID,
			Role:      cfg.Role,
			Emoji:     cfg.Emoji,
			Color:     cfg.Color,
			LogPath:   cfg.LogPath(),
			DBPath:    cfg.DBPath(),
			LockPath:  cfg.LockPath(),
			PlistPath: cfg.PlistPath(),
			Label:     cfg.LaunchdLabel(),
			Rooms: func() map[string]any {
				m := make(map[string]any, len(cfg.Rooms))
				for k, v := range cfg.Rooms {
					m[k] = v
				}
				return m
			}(),
			Command: []string{
				cfg.PythonBin(),
				cfg.RunnerPath(),
				"--agent", cfg.ID,
			},
			Runtime: map[string]any{
				"working_dir": cfg.WorkingDir(),
			},
		})
	}
	return agents
}

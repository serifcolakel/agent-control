package strategies

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"strings"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

var tmplRe = regexp.MustCompile(`\{\{(\w+)\}\}`)

func resolveTemplateVars(text string, agentConfig map[string]any) string {
	return tmplRe.ReplaceAllStringFunc(text, func(match string) string {
		key := tmplRe.FindStringSubmatch(match)
		if len(key) < 2 {
			return match
		}
		k := key[1]
		if rt, ok := agentConfig["runtime"].(map[string]any); ok {
			if env, ok := rt["env"].(map[string]any); ok {
				if v, ok := env[k]; ok {
					return fmt.Sprint(v)
				}
			}
		}
		if v := os.Getenv(k); v != "" {
			return v
		}
		return match
	})
}

type PromptManager struct{}

func runtimeConfig(agentConfig map[string]any) map[string]any {
	if rt, ok := agentConfig["runtime"].(map[string]any); ok {
		return rt
	}
	return map[string]any{}
}

func (pm *PromptManager) ResponseContract(agentConfig map[string]any) string {
	rt := runtimeConfig(agentConfig)
	switch v := rt["response_contract"].(type) {
	case string:
		return strings.TrimSpace(v)
	case map[string]any, []any:
		data, _ := json.MarshalIndent(v, "", "  ")
		return string(data)
	}
	return ""
}

func (pm *PromptManager) PromptOnlyDescription(agentConfig map[string]any) string {
	rt := runtimeConfig(agentConfig)
	if desc, ok := rt["prompt_only_description"].(string); ok && strings.TrimSpace(desc) != "" {
		return strings.TrimSpace(desc)
	}
	return "No external task was provided by tracker.\nContinue autonomous work according to the active prompt, project context, and recent memory."
}

func (pm *PromptManager) ValidationDescription(agentConfig map[string]any, providerName string) string {
	rt := runtimeConfig(agentConfig)
	if desc, ok := rt["validation_description"].(string); ok && strings.TrimSpace(desc) != "" {
		return strings.TrimSpace(desc)
	}
	return fmt.Sprintf("Validate provider execution path for %s.", providerName)
}

func (pm *PromptManager) ValidationPrompt(agentConfig map[string]any) string {
	rt := runtimeConfig(agentConfig)
	if p, ok := rt["validation_prompt"].(string); ok && strings.TrimSpace(p) != "" {
		return resolveTemplateVars(strings.TrimSpace(p), agentConfig)
	}
	return resolveTemplateVars(pm.ResponseContract(agentConfig), agentConfig)
}

func (pm *PromptManager) BuildPrompt(task models.Task, memory models.MemoryContext, agentConfig map[string]any) string {
	instruction := os.Getenv("AGENT_PROMPT_OVERRIDE")
	if instruction == "" {
		if inst, ok := agentConfig["instruction"].(string); ok {
			instruction = inst
		}
	}

	taskBlock := fmt.Sprintf("\n\n## Task\n**%s** — %s\nState: %s | Priority: %d",
		task.Identifier, task.Title, task.StateName, task.Priority)
	if task.URL != "" {
		taskBlock += fmt.Sprintf(" | URL: %s", task.URL)
	}
	desc := task.Description
	if desc == "" {
		desc = "(no description)"
	}
	taskBlock += "\n\n" + desc

	historyBlock := ""
	if len(memory.RecentEvents) > 0 {
		events := memory.RecentEvents
		if len(events) > 5 {
			events = events[:5]
		}
		data, _ := json.MarshalIndent(events, "", "  ")
		historyBlock = "\n\n## Recent events\n```json\n" + string(data) + "\n```"
	}

	handoffBlock := ""
	if len(memory.RecentHandoffs) > 0 {
		data, _ := json.MarshalIndent(memory.RecentHandoffs, "", "  ")
		handoffBlock = "\n\n## Previous handoffs\n```json\n" + string(data) + "\n```"
	}

	skillsBlock := ""
	if skills, ok := agentConfig["skills"].([]any); ok {
		var lines []string
		for _, s := range skills {
			lines = append(lines, fmt.Sprintf("- %s", s))
		}
		if len(lines) > 0 {
			skillsBlock = "\n\n## Skills\n" + strings.Join(lines, "\n")
		}
	}

	contract := pm.ResponseContract(agentConfig)
	contractBlock := ""
	if contract != "" {
		contractBlock = "\n\n## Response Contract\n" + contract
	}

	prompt := strings.TrimSpace(instruction + taskBlock + historyBlock + handoffBlock + skillsBlock + contractBlock)
	return resolveTemplateVars(prompt, agentConfig)
}

// GetStrategy returns a PromptManager instance.
func GetStrategy() *PromptManager {
	return &PromptManager{}
}

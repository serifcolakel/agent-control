package provider

import (
	"github.com/serifcolakel/agent-control/core/internal/models"
)

// NoopProviderAdapter is a no-operation provider that always returns "blocked".
type NoopProviderAdapter struct{}

func (p *NoopProviderAdapter) Run(task models.Task, memory models.MemoryContext, prompt string) models.ProviderResult {
	return models.ProviderResult{
		Status:  "blocked",
		Summary: "Noop provider selected. Task " + task.Identifier + " analyzed but not executed.",
	}
}

func (p *NoopProviderAdapter) PreflightCheck() models.ProviderResult {
	return DefaultPreflightCheck()
}

var _ ProviderAdapter = (*NoopProviderAdapter)(nil)

package tracker

import (
	"github.com/serifcolakel/agent-control/core/internal/models"
)

// TrackerAdapter is the interface every task-source tracker must implement.
type TrackerAdapter interface {
	FetchReadyTasks(limit int) ([]models.Task, error)
	MoveToInProgress(task models.Task) error
	PublishHandoff(task models.Task, result models.ProviderResult) error
	MoveAfterResult(task models.Task, result models.ProviderResult) error
}

// NoopTrackerAdapter is a no-op tracker that returns empty task lists.
type NoopTrackerAdapter struct{}

func (t *NoopTrackerAdapter) FetchReadyTasks(limit int) ([]models.Task, error) {
	return []models.Task{}, nil
}

func (t *NoopTrackerAdapter) MoveToInProgress(task models.Task) error {
	return nil
}

func (t *NoopTrackerAdapter) PublishHandoff(task models.Task, result models.ProviderResult) error {
	return nil
}

func (t *NoopTrackerAdapter) MoveAfterResult(task models.Task, result models.ProviderResult) error {
	return nil
}

var _ TrackerAdapter = (*NoopTrackerAdapter)(nil)

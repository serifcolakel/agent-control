from __future__ import annotations

from abc import ABC, abstractmethod

from .models import ProviderResult, Task


class TrackerAdapter(ABC):
    @abstractmethod
    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        raise NotImplementedError

    @abstractmethod
    def move_to_in_progress(self, task: Task) -> None:
        raise NotImplementedError

    @abstractmethod
    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        raise NotImplementedError

    @abstractmethod
    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        raise NotImplementedError


class NoopTrackerAdapter(TrackerAdapter):
    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        return []

    def move_to_in_progress(self, task: Task) -> None:
        pass

    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        pass

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        pass

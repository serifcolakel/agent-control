from __future__ import annotations

from abc import ABC, abstractmethod

from .models import MemoryContext, ProviderResult, Task


class ProviderAdapter(ABC):
    @abstractmethod
    def run(self, task: Task, memory: MemoryContext, prompt: str) -> ProviderResult:
        raise NotImplementedError

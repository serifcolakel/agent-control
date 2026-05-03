from __future__ import annotations

from .models import MemoryContext, ProviderResult, Task
from .provider_base import ProviderAdapter


class NoopProviderAdapter(ProviderAdapter):
    def run(self, task: Task, memory: MemoryContext, agent_persona: str = "") -> ProviderResult:
        _ = memory
        return ProviderResult(
            status="blocked",
            summary=f"Noop provider selected. Task {task.identifier} analyzed but not executed.",
            blockers=["PROVIDER_TYPE=noop is non-executing by design"],
            next_action="Switch PROVIDER_TYPE to openai or another execution adapter.",
        )

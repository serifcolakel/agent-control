from __future__ import annotations

from datetime import datetime, timezone
from dataclasses import dataclass, field
from typing import Any


@dataclass
class Task:
    id: str
    identifier: str
    title: str
    description: str
    priority: int
    state_name: str
    url: str
    labels: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ProviderResult:
    status: str
    summary: str
    blockers: list[str] = field(default_factory=list)
    next_action: str = ""
    raw_output: str = ""
    run_meta: dict[str, Any] = field(default_factory=dict)


@dataclass
class MemoryContext:
    task_id: str
    recent_events: list[dict[str, Any]]
    recent_handoffs: list[dict[str, Any]]


@dataclass
class Event:
    agent_id: str
    event_type: str
    task_identifier: str | None = None
    task_title: str | None = None
    payload: dict[str, Any] | None = None
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

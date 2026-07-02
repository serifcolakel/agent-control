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
    raw_output: str = ""
    run_meta: dict[str, Any] = field(default_factory=dict)
    payload: dict[str, Any] = field(default_factory=dict)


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


@dataclass
class Hook:
    """A lifecycle hook attached to an agent.

    ``trigger`` is one of:
        pre   — runs before provider execution; can abort the cycle
        post  — runs after task finalization
        error — runs on exception during task processing
        watch — runs concurrently alongside the provider subprocess

    ``hook_type`` is either ``command`` (shell script/CLI) or ``webhook`` (HTTP POST).
    """
    id: str
    agent_id: str
    trigger: str = "pre"
    hook_type: str = "command"
    command: str = ""
    url: str = ""
    headers_json: str = "{}"
    timeout: int = 30
    enabled: bool = True
    abort_on_fail: bool = False
    created_at: str = ""
    updated_at: str = ""


@dataclass
class HookResult:
    success: bool = True
    output: str = ""
    error: str = ""

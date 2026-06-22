from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter


def _parse_frontmatter(content: str) -> tuple[dict[str, str], str]:
    """Extract YAML-like frontmatter and body from a markdown string.

    Returns:
        (frontmatter dict, body string). Returns empty dict and full content
        when frontmatter is missing, malformed, or empty.
    """
    if not content.startswith("---"):
        return {}, content
    end = content.find("---", 3)
    if end == -1:
        return {}, content
    raw = content[3:end].strip()
    body = content[end + 3:].strip()
    fm: dict[str, str] = {}
    for line in raw.splitlines():
        if ":" in line:
            k, _, v = line.partition(":")
            fm[k.strip()] = v.strip()
    return fm, body


class LocalTrackerAdapter(TrackerAdapter):
    def __init__(self, tasks_dir: str, states: dict[str, Any] | None = None) -> None:
        self.tasks_dir = Path(tasks_dir)
        self.states = states or {}
        self.todo_dir = self.tasks_dir / "todo"
        self.in_progress_dir = self.tasks_dir / "in-progress"
        self.done_dir = self.tasks_dir / "done"
        self.blocked_dir = self.tasks_dir / "blocked"

        for directory in (self.todo_dir, self.in_progress_dir, self.done_dir, self.blocked_dir):
            directory.mkdir(parents=True, exist_ok=True)

    def _ensure_dirs(self) -> None:
        for directory in (self.todo_dir, self.in_progress_dir, self.done_dir, self.blocked_dir):
            if not directory.exists():
                directory.mkdir(parents=True, exist_ok=True)

    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        self._ensure_dirs()
        files = sorted(self.todo_dir.glob("*.md"))[: max(0, limit)]
        tasks: list[Task] = []
        for idx, file in enumerate(files):
            ident = file.stem
            title = ident.replace("-", " ")
            try:
                content = file.read_text(encoding="utf-8")
            except Exception:
                logging.warning("Failed to read task file: %s", file)
                content = ""
            fm, description = _parse_frontmatter(content)
            task_title = fm.get("title") or fm.get("Title") or title
            tasks.append(
                Task(
                    id=str(file),
                    identifier=fm.get("id") or fm.get("ID") or ident,
                    title=task_title,
                    description=description or content,
                    priority=idx + 1,
                    state_name="Todo",
                    url=str(file),
                )
            )
        return tasks

    def move_to_in_progress(self, task: Task) -> None:
        src = Path(task.id)
        if not src.exists():
            return
        dest = self.in_progress_dir / src.name
        src.rename(dest)
        task.id = str(dest)
        task.state_name = "In Progress"

    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        p = Path(task.id)
        if not p.exists():
            return

        body = (result.raw_output or result.summary or "").strip()
        if not body:
            return
        handoff = ["\n\n---\n", f"{body}\n"]

        with p.open("a", encoding="utf-8") as f:
            f.writelines(handoff)

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        p = Path(task.id)
        if not p.exists():
            return

        if result.status in {"success", "completed"}:
            target_name = "done"
        elif result.status == "blocked":
            target_name = "blocked"
        else:
            target_name = str(self.states.get("next_state") or "done").strip().lower()
        directory_map = {
            "todo": self.todo_dir,
            "in-progress": self.in_progress_dir,
            "done": self.done_dir,
            "blocked": self.blocked_dir,
        }
        dest_dir = directory_map.get(target_name, self.done_dir)
        dest = dest_dir / p.name
        p.rename(dest)
        task.id = str(dest)
        task.state_name = target_name

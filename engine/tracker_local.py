from __future__ import annotations

from pathlib import Path

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter


class LocalTrackerAdapter(TrackerAdapter):
    def __init__(self, tasks_dir: str) -> None:
        self.tasks_dir = Path(tasks_dir)
        self.todo_dir = self.tasks_dir / "todo"
        self.in_progress_dir = self.tasks_dir / "in-progress"
        self.done_dir = self.tasks_dir / "done"
        self.blocked_dir = self.tasks_dir / "blocked"

        for directory in (self.todo_dir, self.in_progress_dir, self.done_dir, self.blocked_dir):
            directory.mkdir(parents=True, exist_ok=True)

    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        files = sorted(self.todo_dir.glob("*.md"))[: max(0, limit)]
        tasks: list[Task] = []
        for idx, file in enumerate(files):
            ident = file.stem
            title = ident.replace("-", " ")
            try:
                content = file.read_text(encoding="utf-8")
            except Exception:
                content = ""
            tasks.append(
                Task(
                    id=str(file),
                    identifier=ident,
                    title=title,
                    description=content,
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

        handoff = [
            "\n\n---\n",
            "### Supervisor Handoff\n",
            f"- Status: {result.status}\n",
            f"- Summary: {result.summary}\n",
            "\n#### Blockers\n",
        ]
        if result.blockers:
            handoff.extend([f"- {b}\n" for b in result.blockers])
        else:
            handoff.append("- None\n")
        handoff.extend([
            "\n#### Next Action\n",
            f"- {result.next_action or 'Continue from latest context.'}\n",
        ])

        with p.open("a", encoding="utf-8") as f:
            f.writelines(handoff)

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        p = Path(task.id)
        if not p.exists():
            return

        if result.status == "success":
            dest = self.done_dir / p.name
            p.rename(dest)
            task.id = str(dest)
            task.state_name = "Done"
        elif result.status == "blocked":
            dest = self.blocked_dir / p.name
            p.rename(dest)
            task.id = str(dest)
            task.state_name = "Blocked"
        elif result.status == "failed":
            dest = self.todo_dir / p.name
            p.rename(dest)
            task.id = str(dest)
            task.state_name = "Todo"

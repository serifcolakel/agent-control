from __future__ import annotations

import logging
import subprocess
from datetime import datetime, timezone
from typing import Any

from .memory import MemoryStore
from .models import ProviderResult, Task
from .notifications import send_telegram_message
from .provider_base import ProviderAdapter
from .strategies import PromptManager
from .tracker_base import TrackerAdapter

try:
    from .hooks import HookRunner
except ImportError:
    HookRunner = None


class Orchestrator:
    """Coordinates task lifecycle: fetch, process, finalize.

    Owns the interaction between tracker (where tasks come from), provider
    (who executes them), and memory (where results are stored). Runs either
    continuous cycles or one-shot discovery.
    """

    def __init__(
        self,
        agent_id: str,
        agent_type: str,
        agent_config: dict,
        tracker: TrackerAdapter,
        provider: ProviderAdapter,
        memory: MemoryStore,
        max_tasks_per_cycle: int = 1,
        cooldown_minutes_on_failure: int = 20,
        target_repo_dir: str = ".",
        hook_runner: Any | None = None,
    ) -> None:
        self.agent_id = agent_id
        self.agent_config = agent_config
        self.tracker = tracker
        self.provider = provider
        self.memory = memory
        self.max_tasks_per_cycle = max_tasks_per_cycle
        self.cooldown_minutes_on_failure = cooldown_minutes_on_failure
        self.target_repo_dir = target_repo_dir
        self.prompt_manager = PromptManager()
        self.hook_runner = hook_runner

    def check_cycle_gate(self) -> bool:
        """Run pre-hooks as a cycle gate. Returns False if a pre-hook blocks the cycle."""
        if not self.hook_runner:
            return True
        ctx = {
            "agent_id": self.agent_id,
            "trigger": "pre",
            "task_identifier": "CYCLE-GATE",
            "task_title": "Cycle gate — before any task or pre-flight",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        pre_result = self.hook_runner.run_pre_hooks(ctx)
        if not pre_result.success:
            logging.info(
                "[%s] Pre-hook blocked cycle start. Skipping this cycle.",
                self.agent_id,
            )
            self.memory.record_event(self.agent_id, "cycle_aborted", "CYCLE-GATE", "Pre-hook blocked")
            return False
        return True

    def run_cycle(self) -> int:
        """Execute one full task cycle.

        Fetches ready tasks from the tracker, processes up to
        ``max_tasks_per_cycle``, and returns the number of tasks completed.

        Returns:
            Number of tasks successfully processed this cycle.
        """
        self.memory.record_event(self.agent_id, "cycle_start")

        candidates = self.tracker.fetch_ready_tasks(limit=20)

        if not candidates:
            logging.info("[%s] No eligible tasks found.", self.agent_id)
            if self._should_run_without_tasks():
                logging.info("[%s] Running prompt-only cycle (no tasks).", self.agent_id)
                synthetic_task = self._build_prompt_only_task()
                if self._process_task(synthetic_task):
                    self._git_commit_metadata(synthetic_task)
                    self._send_startup_message_if_needed()
                    return 1
            self.memory.record_event(self.agent_id, "idle")
            self._send_startup_message_if_needed()
            return 0

        processed = 0
        for task in candidates:
            if processed >= self.max_tasks_per_cycle:
                break
            if self.memory.is_in_cooldown(task.id):
                logging.info("[%s] Skipping %s (cooldown)", self.agent_id, task.identifier)
                continue

            self._sync_repo(task)

            if self._process_task(task):
                processed += 1
                self._git_commit_metadata(task)

        self._send_startup_message_if_needed()
        return processed

    def _should_run_without_tasks(self) -> bool:
        runtime = self.agent_config.get("runtime") if isinstance(self.agent_config.get("runtime"), dict) else {}
        runtime_flag = runtime.get("run_without_tasks")
        if isinstance(runtime_flag, bool):
            return runtime_flag

        # Prompt-driven mode: if prompt/instruction exists, allow autonomous cycles
        # even when tracker returns no tasks.
        instruction = str(self.agent_config.get("instruction") or "").strip()
        return bool(instruction)

    def _build_prompt_only_task(self) -> Task:
        return Task(
            id=f"prompt-only-{self.agent_id}",
            identifier=f"PROMPT-ONLY-{self.agent_id.upper()}",
            title="Prompt-only autonomous cycle",
            description=self.prompt_manager.prompt_only_description(self.agent_config),
            priority=5,
            state_name="PromptOnly",
            url="",
            metadata={"synthetic": True},
        )

    def _sync_repo(self, task: Task) -> None:
        repo_sync = self.agent_config.get("repo_sync") or {}
        if not repo_sync.get("enabled", False):
            return
        if not self.target_repo_dir or self.target_repo_dir == ".":
            return
        try:
            remote = str(repo_sync.get("remote") or "origin")
            branch = str(repo_sync.get("branch") or "")
            self._run_git(["fetch", remote], context="repo_sync.fetch")
            if branch and repo_sync.get("checkout_branch", False):
                self._run_git(["checkout", branch], context="repo_sync.checkout")
            pull_args = ["git", "pull", "--ff-only", remote]
            if branch:
                pull_args.append(branch)
            self._run_git(pull_args[1:], context="repo_sync.pull")
        except Exception as exc:
            logging.error("[%s] Repo sync failed: %s", self.agent_id, exc)

    def _process_task(self, task: Task) -> bool:
        started_at = datetime.now(timezone.utc)
        logging.info("[%s] Processing %s (%s)", self.agent_id, task.identifier, task.title)

        self.memory.record_event(self.agent_id, "task_start", task.identifier, task.title)

        try:
            synthetic = bool((task.metadata or {}).get("synthetic"))
            if not synthetic:
                self.tracker.move_to_in_progress(task)
            try:
                task_link = f"[{task.identifier}]({task.url})" if task.url else task.identifier
                send_telegram_message(f"🏗 *{self.agent_id} started*\n\n{task_link} - {task.title}")
            except Exception:
                logging.warning("[%s] Telegram task_start notification failed", self.agent_id)

            context = self.memory.build_context(task)
            prompt = self.prompt_manager.build_prompt(task, context, self.agent_config)

            hook_context: dict[str, Any] | None = None
            watch_proc: Any = None
            if self.hook_runner:
                hook_context = {
                    "agent_id": self.agent_id,
                    "trigger": "pre",
                    "task_identifier": task.identifier,
                    "task_title": task.title,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                # Pre-hooks already ran at cycle start — only spawn watch here
                watch_proc = self.hook_runner.spawn_watch_hook(hook_context)

            result = self.provider.run(task, context, prompt)

            if watch_proc is not None:
                watch_result = self.hook_runner.check_watch_hook(watch_proc)

        except Exception as exc:
            finished_at = datetime.now(timezone.utc)

            if self.hook_runner:
                error_context = {
                    "agent_id": self.agent_id,
                    "trigger": "error",
                    "task_identifier": task.identifier,
                    "task_title": task.title,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "error": str(exc),
                }
                self.hook_runner.run_error_hooks(error_context)

            result = ProviderResult(
                status="failed",
                summary=f"Orchestrator exception: {exc}",
                raw_output=str(exc),
            )
            self._finalize_task(task, result, started_at, finished_at, error_text=str(exc))
            self.memory.record_event(self.agent_id, "task_failed", task.identifier, task.title)
            logging.exception("[%s] Task %s failed", self.agent_id, task.identifier)
            send_telegram_message(
                f"❌ *{self.agent_id} Error*\n\n[{task.identifier}]({task.url}) - `{str(exc)[:200]}`"
            )
            return False

        finished_at = datetime.now(timezone.utc)
        self._finalize_task(task, result, started_at, finished_at)

        if result.status == "blocked":
            event_type = "task_blocked"
        else:
            event_type = "task_done" if result.status == "completed" else "task_failed"
        self.memory.record_event(self.agent_id, event_type, task.identifier, task.title)

        if self.hook_runner:
            post_context = {
                "agent_id": self.agent_id,
                "trigger": "post",
                "task_identifier": task.identifier,
                "task_title": task.title,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "result_status": result.status,
                "result_summary": result.summary,
            }
            self.hook_runner.run_post_hooks(post_context)

        if result.status == "completed":
            status_emoji = "✅"
        elif result.status == "blocked":
            status_emoji = "⚠️"
        else:
            status_emoji = "❌"
        try:
            status_text = result.status
            task_link = f"[{task.identifier}]({task.url})" if task.url else task.identifier
            send_telegram_message(
                f"{status_emoji} *{self.agent_id} {status_text.upper()}*\n\n{task_link} - {result.summary}"
            )
        except Exception:
            logging.warning("[%s] Telegram task_result notification failed", self.agent_id)

        logging.info("[%s] Task %s → status=%s", self.agent_id, task.identifier, result.status)
        return result.status == "completed"

    def _finalize_task(
        self,
        task: Task,
        result: ProviderResult,
        started_at: datetime,
        finished_at: datetime,
        error_text: str = "",
    ) -> None:
        provider_name = type(self.provider).__name__
        self.memory.save_run(
            task=task,
            provider=provider_name,
            started_at=started_at,
            finished_at=finished_at,
            result=result,
            error_text=error_text,
            agent_id=self.agent_id,
        )
        self.memory.save_handoff(task, result)
        synthetic = bool((task.metadata or {}).get("synthetic"))
        if not synthetic:
            try:
                self.tracker.publish_handoff(task, result)
            except Exception as exc:
                logging.warning("[%s] Tracker handoff publish failed for %s: %s", self.agent_id, task.identifier, exc)
            try:
                self.tracker.move_after_result(task, result)
            except Exception as exc:
                logging.warning("[%s] Tracker state update failed for %s: %s", self.agent_id, task.identifier, exc)

        if result.status == "blocked":
            self.memory.set_cooldown(task.id, max(60, self.cooldown_minutes_on_failure), result.summary)
        elif result.status != "completed":
            self.memory.set_cooldown(task.id, self.cooldown_minutes_on_failure, result.summary)
        else:
            self.memory.clear_cooldown(task.id)

    def _send_startup_message_if_needed(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        key = f"last_startup_{self.agent_id}"
        if self.memory.get_kv(key) == today:
            return

        role = self.agent_config.get("role", self.agent_id)
        emoji = self.agent_config.get("emoji", "🤖")
        send_telegram_message(f"{emoji} *{role} ready* 🚀")
        self.memory.set_kv(key, today)

    def _git_commit_metadata(self, task: Task) -> None:
        try:
            staged = self._run_git(["diff", "--cached", "--name-only"], context="metadata.staged")
            if staged.returncode != 0 or not staged.stdout.strip():
                return
            res = self._run_git(["rev-parse", "--abbrev-ref", "HEAD"], context="metadata.branch")
            branch = res.stdout.strip()
            msg = f"chore(supervisor): update state for {task.identifier} on {branch}"
            self._run_git(["commit", "-m", msg], context="metadata.commit")
        except Exception as exc:
            logging.error("[%s] Metadata commit failed: %s", self.agent_id, exc)

    def _run_git(self, args: list[str], context: str) -> subprocess.CompletedProcess[str]:
        cmd = ["git", *args]
        cwd = self.target_repo_dir
        if not cwd or cwd == ".":
            cwd = None
        completed = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=False,
            cwd=cwd,
            timeout=30,
        )
        if completed.returncode != 0:
            logging.warning(
                "[%s] git command failed (%s, rc=%s, cwd=%s): %s",
                self.agent_id,
                context,
                completed.returncode,
                self.target_repo_dir,
                (completed.stderr or completed.stdout or "").strip()[:500],
            )
        return completed

    def run_discovery(self) -> int:
        """Run a single discovery cycle (codebase audit + backlog management).

        Builds a synthetic PO-AGENT task and runs it once through the provider.

        Returns:
            1 on completion.
        """
        task = Task(
            id="discovery-agent",
            identifier="PO-AGENT",
            title="Discovery cycle",
            description=self.agent_config.get("instruction", "Run a discovery cycle based on current context."),
            priority=1,
            state_name="Discovery",
            url="",
        )
        context = self.memory.build_context(task)
        prompt = self.prompt_manager.build_prompt(task, context, self.agent_config)
        result = self.provider.run(task, context, prompt)
        logging.info("[%s] Discovery finished: %s", self.agent_id, result.summary)
        send_telegram_message(f"🔍 *{self.agent_id} discovery done*\n\n{result.summary}")
        self._git_commit_metadata(task)
        return 1

from __future__ import annotations

import json
import logging
import os
import sqlite3
import subprocess
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from .models import Hook, HookResult


class HookRunner:
    def __init__(
        self,
        db_path: str | Path,
        agent_id: str,
        working_dir: str | Path = ".",
        agent_env: dict[str, str] | None = None,
    ) -> None:
        self.db_path = str(db_path)
        self.agent_id = agent_id
        self.working_dir = str(working_dir)
        self.agent_env = agent_env or {}
        self._ensure_table()

    def _ensure_table(self) -> None:
        with self._conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS hooks (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    trigger TEXT NOT NULL DEFAULT 'pre',
                    hook_type TEXT NOT NULL DEFAULT 'command',
                    command TEXT NOT NULL DEFAULT '',
                    url TEXT NOT NULL DEFAULT '',
                    headers_json TEXT NOT NULL DEFAULT '{}',
                    timeout INTEGER NOT NULL DEFAULT 30,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    abort_on_fail INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
            """)
            conn.commit()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _load_hooks(self, trigger: str) -> list[Hook]:
        rows: list[sqlite3.Row] = []
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM hooks WHERE agent_id=? AND trigger=? AND enabled=1 ORDER BY id",
                (self.agent_id, trigger),
            ).fetchall()
        hooks: list[Hook] = []
        for r in rows:
            hooks.append(
                Hook(
                    id=r["id"],
                    agent_id=r["agent_id"],
                    trigger=r["trigger"],
                    hook_type=r["hook_type"],
                    command=r["command"],
                    url=r["url"],
                    headers_json=r["headers_json"],
                    timeout=r["timeout"],
                    enabled=bool(r["enabled"]),
                    abort_on_fail=bool(r["abort_on_fail"]),
                    created_at=r["created_at"],
                    updated_at=r["updated_at"],
                )
            )
        return hooks

    def _build_hook_env(self, context: dict) -> dict[str, str]:
        env = os.environ.copy()
        env["SUPERVISOR_HOOK_CONTEXT_JSON"] = json.dumps(context)
        # Layer agent runtime env on top so hooks run with the same env as the agent
        # (especially important for launchd services with minimal PATH)
        env.update(self.agent_env)
        return env

    def _run_command_hook(self, hook: Hook, context: dict) -> HookResult:
        env = self._build_hook_env(context)
        try:
            res = subprocess.run(
                ["/bin/sh", "-lc", hook.command],
                timeout=hook.timeout,
                capture_output=True,
                text=True,
                env=env,
                cwd=self.working_dir,
            )
            output = (res.stdout or "") + (res.stderr or "")
            return HookResult(success=res.returncode == 0, output=output)
        except subprocess.TimeoutExpired as exc:
            return HookResult(
                success=False,
                output=(exc.stdout or "") + (exc.stderr or ""),
                error=f"Command timed out after {hook.timeout}s",
            )
        except Exception as exc:
            return HookResult(success=False, output="", error=str(exc))

    def _run_webhook_hook(self, hook: Hook, context: dict) -> HookResult:
        try:
            body = json.dumps(context).encode("utf-8")
            headers = json.loads(hook.headers_json) if hook.headers_json.strip() else {}
            headers.setdefault("Content-Type", "application/json")
            req = urllib.request.Request(
                hook.url,
                data=body,
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=hook.timeout) as resp:
                status = resp.status
                output = resp.read().decode("utf-8", errors="replace")
            return HookResult(success=200 <= status < 300, output=output)
        except urllib.error.HTTPError as exc:
            return HookResult(
                success=False,
                output=exc.read().decode("utf-8", errors="replace"),
                error=f"HTTP {exc.code}: {exc.reason}",
            )
        except Exception as exc:
            return HookResult(success=False, output="", error=str(exc))

    def _execute_hook(self, hook: Hook, context: dict) -> HookResult:
        logging.info(
            "[hooks] Executing %s hook %s (%s) for agent %s",
            hook.trigger, hook.id, hook.hook_type, self.agent_id,
        )
        if hook.hook_type == "webhook":
            result = self._run_webhook_hook(hook, context)
        else:
            result = self._run_command_hook(hook, context)
        logging.info(
            "[hooks] Hook %s finished: success=%s", hook.id, result.success,
        )
        return result

    def run_pre_hooks(self, context: dict) -> HookResult:
        hooks = self._load_hooks("pre")
        first_failure: HookResult | None = None
        for hook in hooks:
            result = self._execute_hook(hook, context)
            if not result.success:
                if hook.abort_on_fail:
                    return result
                if first_failure is None:
                    first_failure = result
        return first_failure or HookResult(success=True)

    def run_post_hooks(self, context: dict) -> list[HookResult]:
        hooks = self._load_hooks("post")
        results: list[HookResult] = []
        for hook in hooks:
            results.append(self._execute_hook(hook, context))
        return results

    def spawn_watch_hook(self, context: dict) -> subprocess.Popen | None:
        hooks = self._load_hooks("watch")
        if not hooks:
            return None
        hook = hooks[0]
        env = self._build_hook_env(context)
        logging.info(
            "[hooks] Spawning watch hook %s for agent %s",
            hook.id, self.agent_id,
        )
        try:
            proc = subprocess.Popen(
                ["/bin/sh", "-lc", hook.command],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                env=env,
                cwd=self.working_dir,
                start_new_session=True,
            )
            return proc
        except Exception as exc:
            logging.error("[hooks] Failed to spawn watch hook: %s", exc)
            return None

    def check_watch_hook(self, proc: subprocess.Popen | None) -> HookResult | None:
        if proc is None:
            return None
        returncode = proc.poll()
        if returncode is None:
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                return HookResult(success=False, output="", error="Watch hook still running after check")
        stdout, stderr = "", ""
        try:
            if proc.stdout:
                stdout = proc.stdout.read()
            if proc.stderr:
                stderr = proc.stderr.read()
        except Exception:
            pass
        returncode = proc.poll()
        output = (stdout or "") + (stderr or "")
        if returncode is None:
            return HookResult(success=False, output=output, error="Watch hook did not terminate")
        return HookResult(success=returncode == 0, output=output)

    def run_error_hooks(self, context: dict) -> list[HookResult]:
        hooks = self._load_hooks("error")
        results: list[HookResult] = []
        for hook in hooks:
            results.append(self._execute_hook(hook, context))
        return results

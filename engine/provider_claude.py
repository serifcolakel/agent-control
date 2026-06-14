from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import tempfile
import time
from dataclasses import asdict

from .models import MemoryContext, ProviderResult, Task
from .provider_base import ProviderAdapter


class ClaudeProviderAdapter(ProviderAdapter):
    """Runs Claude Code CLI and forwards prompt-defined output."""

    def __init__(
        self,
        model: str = "haiku",
        timeout_seconds: int = 900,
        dangerously_skip_permissions: bool = True,
        target_repo_dir: str = ".",
        extra_args: list[str] | None = None,
    ) -> None:
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.dangerously_skip_permissions = dangerously_skip_permissions
        self.target_repo_dir = target_repo_dir
        self.extra_args = extra_args or []
        self._claude_bin = os.getenv("AGENT_BIN", os.getenv("CLAUDE_BIN", "claude"))

    def run(self, task: Task, memory: MemoryContext, prompt: str) -> ProviderResult:

        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".md", delete=False, encoding="utf-8"
        ) as tmp:
            tmp.write(prompt)
            prompt_file = tmp.name

        cmd = self._build_command(prompt_file)
        env = self._build_env(task, memory)

        logging.info("Claude provider starting for %s (model=%s)", task.identifier, self.model)
        start_ts = time.perf_counter()

        try:
            completed = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=self.timeout_seconds,
                env=env,
                cwd=self.target_repo_dir,
                check=False,
            )
            elapsed = time.perf_counter() - start_ts
            logging.info(
                "Claude provider finished for %s (rc=%s, %.2fs)",
                task.identifier,
                completed.returncode,
                elapsed,
            )

            output = (completed.stdout or "").strip()
            stderr = (completed.stderr or "").strip()

            if output:
                logging.info("Claude stdout (first 1200): %s", output[:1200])
            if stderr:
                logging.info("Claude stderr (first 600): %s", stderr[:600])

            from .provider_base import _detect_quota_error
            combined_out = output + "\n" + stderr

            parsed = self._parse_output(output)
            if parsed:
                status = "completed" if completed.returncode == 0 else "failed"
                summary = str(parsed.get("summary") or parsed.get("message") or output[:700])
                if status == "failed":
                    quota_reason = _detect_quota_error(combined_out)
                    if quota_reason:
                        status = "blocked"
                        summary = f"Claude blocked: {quota_reason}. Summary: {summary}"
                return ProviderResult(
                    status=status,
                    summary=summary,
                    raw_output=output,
                    payload=parsed,
                )

            status = "completed" if completed.returncode == 0 else "failed"
            summary = output[:700] or stderr[:700] or "Claude returned no output."
            if status == "failed":
                quota_reason = _detect_quota_error(combined_out)
                if quota_reason:
                    status = "blocked"
                    summary = f"Claude blocked: {quota_reason}. Output: {summary}"
            return ProviderResult(
                status=status,
                summary=summary,
                raw_output=output or stderr,
            )

        except subprocess.TimeoutExpired:
            return ProviderResult(
                status="failed",
                summary=f"Claude CLI timed out after {self.timeout_seconds}s.",
            )
        except FileNotFoundError:
            return ProviderResult(
                status="blocked",
                summary=f"Claude binary not found at '{self._claude_bin}'. Set CLAUDE_BIN env var.",
            )
        finally:
            try:
                os.remove(prompt_file)
            except OSError:
                pass

    def _build_command(self, prompt_file: str) -> list[str]:
        cmd = [
            self._claude_bin,
            "--print",
            "--output-format", "json",
            "--model", self.model,
        ]
        if self.dangerously_skip_permissions:
            cmd.append("--dangerously-skip-permissions")
        cmd.extend(self.extra_args)
        with open(prompt_file, encoding="utf-8") as f:
            cmd.append(f.read())
        return cmd

    def _build_env(self, task: Task, memory: MemoryContext) -> dict[str, str]:
        env = os.environ.copy()
        env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:{env.get('PATH', '')}"
        env["SUPERVISOR_TASK_JSON"] = json.dumps(asdict(task), ensure_ascii=False)
        env["SUPERVISOR_MEMORY_JSON"] = json.dumps(
            {
                "task_id": memory.task_id,
                "recent_events": memory.recent_events,
                "recent_handoffs": memory.recent_handoffs,
            },
            ensure_ascii=False,
        )
        return env


    def _parse_output(self, output: str) -> dict | None:
        if not output:
            return None

        try:
            wrapper = json.loads(output)
            if isinstance(wrapper, dict):
                result = wrapper.get("result") or wrapper.get("output_text")
                if isinstance(result, dict):
                    return result
                if isinstance(result, str) and result.strip():
                    inner = json.loads(result)
                    if isinstance(inner, dict):
                        return inner
                return wrapper
        except (json.JSONDecodeError, ValueError):
            pass

        for match in re.finditer(r"\{[\s\S]*?\}", output):
            try:
                candidate = json.loads(match.group(0))
                if isinstance(candidate, dict):
                    return candidate
            except json.JSONDecodeError:
                continue

        return None

    def preflight_check(self) -> ProviderResult:
        import shutil
        if not shutil.which(self._claude_bin):
            return ProviderResult(
                status="blocked",
                summary=f"Claude binary not found at '{self._claude_bin}'. Please install it or set CLAUDE_BIN.",
            )

        dummy_task = Task(
            id="preflight-check",
            identifier="PREFLIGHT",
            title="Pre-flight Health Check",
            description="Pre-flight verification of Claude LLM provider.",
            priority=1,
            state_name="Preflight",
            url="",
        )
        dummy_context = MemoryContext(task_id="preflight-check", recent_events=[], recent_handoffs=[])
        return self.run(dummy_task, dummy_context, "Write 'OK' and nothing else. This is a preflight check.")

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

_RESULT_SCHEMA = json.dumps({
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "status": {"type": "string", "enum": ["success", "blocked", "failed"]},
        "summary": {"type": "string"},
        "blockers": {"type": "array", "items": {"type": "string"}},
        "next_action": {"type": "string"},
    },
    "required": ["status", "summary", "blockers", "next_action"],
})



class ClaudeProviderAdapter(ProviderAdapter):
    """Runs Claude Code CLI (`claude -p`) with structured JSON output."""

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

            parsed = self._parse_output(output)
            if parsed:
                return ProviderResult(
                    status=parsed.get("status", "failed"),
                    summary=parsed.get("summary", ""),
                    blockers=parsed.get("blockers", []),
                    next_action=parsed.get("next_action", ""),
                    raw_output=output,
                )

            # Fallback: non-zero exit or no JSON
            status = "success" if completed.returncode == 0 else "failed"
            return ProviderResult(
                status=status,
                summary=output[:700] or stderr[:700] or "Claude returned no output.",
                blockers=[] if status == "success" else ["Claude exited with non-zero code and no JSON"],
                next_action="Inspect supervisor log for raw Claude output.",
                raw_output=output or stderr,
            )

        except subprocess.TimeoutExpired:
            return ProviderResult(
                status="failed",
                summary=f"Claude CLI timed out after {self.timeout_seconds}s.",
                blockers=["Claude CLI timeout"],
                next_action="Increase SUPERVISOR_CLI_TIMEOUT_SECONDS or simplify the task.",
            )
        except FileNotFoundError:
            return ProviderResult(
                status="blocked",
                summary=f"Claude binary not found at '{self._claude_bin}'. Set CLAUDE_BIN env var.",
                blockers=["claude binary not found"],
                next_action="Install Claude Code CLI or set CLAUDE_BIN to the correct path.",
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
            "--json-schema", _RESULT_SCHEMA,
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

        # Claude --output-format json wraps result in {"result": "...", ...}
        try:
            wrapper = json.loads(output)
            if isinstance(wrapper, dict):
                # Structured output: result field may already be parsed dict
                result = wrapper.get("result") or wrapper.get("output_text")
                if isinstance(result, dict) and "status" in result:
                    return result
                if isinstance(result, str) and result.strip():
                    inner = json.loads(result)
                    if isinstance(inner, dict) and "status" in inner:
                        return inner
                # Maybe the wrapper itself is the result
                if "status" in wrapper:
                    return wrapper
        except (json.JSONDecodeError, ValueError):
            pass

        # Regex fallback: find first {...} containing "status"
        for match in re.finditer(r"\{[\s\S]*?\}", output):
            try:
                candidate = json.loads(match.group(0))
                if isinstance(candidate, dict) and "status" in candidate:
                    return candidate
            except json.JSONDecodeError:
                continue

        return None

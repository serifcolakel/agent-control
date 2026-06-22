from __future__ import annotations

import json
import logging
import os
import platform
import re
import subprocess
import tempfile
import time
import shutil
import signal
from dataclasses import asdict
from pathlib import Path

from .models import MemoryContext, ProviderResult, Task
from .provider_base import ProviderAdapter


def _shell_command(command: str) -> list[str]:
    if platform.system() == "Windows":
        return ["cmd", "/c", command]
    return ["/bin/sh", "-lc", command]


def _terminate_process_platform(
    proc: subprocess.Popen,
    graceful_only: bool = False,
) -> None:
    try:
        if proc.poll() is not None:
            return
        if platform.system() == "Windows":
            if graceful_only:
                proc.terminate()
            else:
                proc.kill()
            return
        pgid = os.getpgid(proc.pid)
        os.killpg(pgid, signal.SIGTERM)
        if graceful_only:
            time.sleep(0.15)
            if proc.poll() is None:
                os.killpg(pgid, signal.SIGKILL)
        else:
            time.sleep(0.3)
            if proc.poll() is None:
                os.killpg(pgid, signal.SIGKILL)
    except Exception as exc:
        logging.warning("CLI provider: terminate process group error for pid %s: %s", proc.pid, exc)


def _pin_cli_binary(command_template: str) -> str:
    template = (command_template or "").strip()
    if not template:
        return template
    for tool in ("codex", "opencode", "claude", "gemini", "copilot"):
        if not re.match(rf"^{re.escape(tool)}(?=\s|$)", template):
            continue
        resolved = shutil.which(tool)
        if not resolved:
            return template
        return re.sub(
            rf"^{re.escape(tool)}(?=\s|$)",
            f'"{resolved}"',
            template,
            count=1,
        )
    return template


class CliProviderAdapter(ProviderAdapter):
    def __init__(
        self,
        command_template: str,
        timeout_seconds: int = 300,
        target_repo_dir: str = ".",
    ) -> None:
        self.command_template = command_template.strip()
        self.timeout_seconds = timeout_seconds
        self.target_repo_dir = target_repo_dir
        self._timeout_happened = False

    def run(self, task: Task, memory: MemoryContext, prompt: str) -> ProviderResult:
        if not self.command_template:
            return ProviderResult(
                status="blocked",
                summary="CLI provider selected but SUPERVISOR_CLI_COMMAND is empty.",
            )

        self._timeout_happened = False

        with tempfile.NamedTemporaryFile(mode="w", suffix=".md", delete=False, encoding="utf-8") as tmp:
            tmp.write(prompt)
            prompt_file = tmp.name
        last_message_file = tempfile.NamedTemporaryFile(mode="w", suffix=".txt", delete=False, encoding="utf-8")
        last_message_file_path = last_message_file.name
        last_message_file.close()

        try:
            template = _pin_cli_binary(self.command_template)
            if "{prompt_file}" not in template:
                if platform.system() == "Windows":
                    template = f'{template} "$(type "{{prompt_file}}")"'
                else:
                    template = f'{template} "$(/bin/cat "{{prompt_file}}")"'
            model_value = (os.getenv("AGENT_MODEL") or os.getenv("PROVIDER_MODEL") or "").strip()
            model_arg_value = f"-m {model_value}" if model_value else ""
            command = template.replace("{prompt_file}", prompt_file)
            command = command.replace("{model_arg}", model_arg_value)
            command = command.replace("{model}", model_value)
            # If model is empty, remove dangling model flags left by templates like `-m {model}`.
            if not model_value:
                command = re.sub(r"(^|\s)--model\s+(?=(--|$))", " ", command)
                command = re.sub(r"(^|\s)-m\s+(?=(--|$))", " ", command)
            command = re.sub(r"\s{2,}", " ", command).strip()
            # Codex streams progress to stderr; capture deterministic final output to a file.
            if "codex" in command and "--output-last-message" not in command and " -o " not in command:
                command = f'{command} --output-last-message "{last_message_file_path}"'
            logging.info(
                "CLI provider command started for %s (timeout=%ss, cwd=%s): %s",
                task.identifier, self.timeout_seconds, self.target_repo_dir, command,
            )
            env = os.environ.copy()
            extra_paths = []
            for tool in ("codex", "opencode", "claude", "gemini", "copilot"):
                resolved = shutil.which(tool)
                if resolved:
                    extra_paths.append(str(os.path.dirname(resolved)))
            for p in sorted(Path.home().glob(".nvm/versions/node/*/bin")):
                if p.exists() and p.is_dir():
                    extra_paths.append(str(p))
            for p in (
                Path.home() / ".local" / "bin",
                Path.home() / "bin",
            ):
                if p.exists() and p.is_dir():
                    extra_paths.append(str(p))
            extra_paths.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"])
            path_entries = list(dict.fromkeys([p for p in extra_paths + [env.get("PATH", "")] if p]))
            env["PATH"] = os.pathsep.join(path_entries)
            env["SUPERVISOR_TASK_JSON"] = json.dumps(asdict(task), ensure_ascii=False)
            env["SUPERVISOR_MEMORY_JSON"] = json.dumps(
                {
                    "task_id": memory.task_id,
                    "recent_events": memory.recent_events,
                    "recent_handoffs": memory.recent_handoffs,
                },
                ensure_ascii=False,
            )

            start_ts = time.perf_counter()
            proc = subprocess.Popen(
                _shell_command(command),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                env=env,
                cwd=self.target_repo_dir,
                start_new_session=platform.system() != "Windows",  # dedicated process group for cleanup
            )
            try:
                stdout_raw, stderr_raw = proc.communicate(timeout=self.timeout_seconds)
            except subprocess.TimeoutExpired:
                elapsed = time.perf_counter() - start_ts
                self._terminate_process_group(proc)
                self._timeout_happened = True
                logging.warning(
                    "CLI provider timed out for %s after %.2f (timeout=%ss)",
                    task.identifier, elapsed, self.timeout_seconds,
                )
                raise
            finally:
                if not self._timeout_happened:
                    self._terminate_process_group(proc, graceful_only=True)
            elapsed = time.perf_counter() - start_ts

            stdout_text = (stdout_raw or "").strip()
            stderr_text = (stderr_raw or "").strip()
            output = stdout_text or stderr_text
            if os.path.exists(last_message_file_path):
                try:
                    final_message = Path(last_message_file_path).read_text(encoding="utf-8").strip()
                    if final_message:
                        output = final_message
                except OSError:
                    pass
            stdout_summary = (stdout_text or "")[:300].replace("\n", " | ")
            logging.info(
                "CLI provider command finished for %s (rc=%s, %.2fs, stdout=%s)",
                task.identifier, proc.returncode, elapsed, stdout_summary,
            )
            if stderr_text:
                stderr_summary = stderr_text[:300].replace("\n", " | ")
                logging.info("CLI stderr for %s: %s", task.identifier, stderr_summary)
            run_meta = self._extract_run_meta(stdout_text + "\n" + stderr_text)

            from .provider_base import _detect_quota_error
            combined_out = stdout_text + "\n" + stderr_text

            parsed = self._try_parse_json(output)
            if parsed is not None:
                status = "completed" if proc.returncode == 0 else "failed"
                summary = str(parsed.get("summary") or parsed.get("message") or "CLI provider returned empty summary.")
                if status == "failed":
                    quota_reason = _detect_quota_error(combined_out)
                    if quota_reason:
                        status = "blocked"
                        summary = f"CLI blocked: {quota_reason}. Summary: {summary}"
                return ProviderResult(
                    status=status,
                    summary=summary,
                    raw_output=output,
                    run_meta=run_meta,
                    payload=parsed,
                )

            status = "completed" if proc.returncode == 0 else "failed"
            summary = output[:700] or "CLI command finished with no output."
            if status == "failed":
                quota_reason = _detect_quota_error(combined_out)
                if quota_reason:
                    status = "blocked"
                    summary = f"CLI blocked: {quota_reason}. Output: {summary}"
            return ProviderResult(
                status=status,
                summary=summary,
                raw_output=output,
                run_meta=run_meta,
            )
        except subprocess.TimeoutExpired:
            summary = f"CLI provider timed out after {self.timeout_seconds}s."
            logging.error("CLI provider %s: %s", task.identifier, summary)
            return ProviderResult(
                status="failed",
                summary=summary,
            )
        finally:
            try:
                os.remove(prompt_file)
            except OSError:
                pass
            try:
                os.remove(last_message_file_path)
            except OSError:
                pass


    def _try_parse_json(self, output: str) -> dict | None:
        if not output:
            return None

        try:
            parsed = json.loads(output)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

        match = re.search(r"\{[\s\S]*\}", output)
        if not match:
            return None

        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            return None

        return None

    def _extract_run_meta(self, text: str) -> dict:
        meta: dict[str, str] = {}
        if not text:
            return meta
        patterns = {
            "session_id": r"session id:\s*([^\n\r]+)",
            "workdir": r"workdir:\s*([^\n\r]+)",
            "model": r"model:\s*([^\n\r]+)",
            "provider": r"provider:\s*([^\n\r]+)",
            "approval": r"approval:\s*([^\n\r]+)",
            "sandbox": r"sandbox:\s*([^\n\r]+)",
            "reasoning_effort": r"reasoning effort:\s*([^\n\r]+)",
        }
        for key, pat in patterns.items():
            m = re.search(pat, text, flags=re.IGNORECASE)
            if m:
                meta[key] = m.group(1).strip()
        return meta

    def _terminate_process_group(self, proc: subprocess.Popen, graceful_only: bool = False) -> None:
        _terminate_process_platform(proc, graceful_only)

    def preflight_check(self) -> ProviderResult:
        if not self.command_template:
            return ProviderResult(
                status="blocked",
                summary="CLI provider selected but command template is empty.",
            )

        dummy_task = Task(
            id="preflight-check",
            identifier="PREFLIGHT",
            title="Pre-flight Health Check",
            description="Pre-flight verification of CLI LLM provider.",
            priority=1,
            state_name="Preflight",
            url="",
        )
        dummy_context = MemoryContext(task_id="preflight-check", recent_events=[], recent_handoffs=[])
        return self.run(dummy_task, dummy_context, "Write 'OK' and nothing else. This is a preflight check.")

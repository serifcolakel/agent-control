from __future__ import annotations

from pathlib import Path
from typing import Any

LEGACY_FOLDERS = ["po-analysis", "dev", "agent-office", "review", "reviewer-agent", "tester-agent"]


def _parse_env_file(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def _cli_tool_from_command(cmd: str) -> tuple[str, str]:
    low = (cmd or "").strip().lower()
    if not low:
        return "codex", "codex"
    tokens = low.split()
    for t in ("codex", "claude", "opencode", "gemini", "copilot"):
        if t in tokens:
            return t, cmd
    for t in ("codex", "claude", "opencode", "gemini", "copilot"):
        if low.startswith(t + " ") or low == t:
            return t, cmd
    return "codex", cmd


def _build_payload(folder: Path, env: dict[str, str]) -> dict[str, Any]:
    aid = folder.name
    role = aid.replace("-", " ").title()

    provider = (env.get("PROVIDER_TYPE") or "cli").strip().lower()
    model = (env.get("PROVIDER_MODEL") or "").strip()
    timeout = int((env.get("SUPERVISOR_CLI_TIMEOUT_SECONDS") or "1200").strip() or 1200)

    cmd = env.get("SUPERVISOR_CLI_COMMAND") or env.get("AGENT_CLI_COMMAND") or ""
    cli_tool, cli_command = _cli_tool_from_command(cmd)

    task_source_type = (env.get("TRACKER_TYPE") or "linear").strip().lower()
    if task_source_type == "file":
        task_source_type = "local"
    if task_source_type not in {"linear", "local", "github"}:
        task_source_type = "linear"

    payload: dict[str, Any] = {
        "id": aid,
        "role": role,
        "provider": provider,
        "model": model,
        "timeout_seconds": timeout,
        "max_tasks_per_cycle": int((env.get("MAX_TASKS_PER_CYCLE") or "1").strip() or 1),
        "cooldown_minutes_on_failure": int((env.get("COOLDOWN_MINUTES_ON_FAILURE") or "20").strip() or 20),
        "task_source": {"type": task_source_type},
        "runtime": {
            "working_dir": ".",
            "lock": f"data/agents/{aid}/.run.lock",
            "log": f"data/agents/{aid}/{aid}.log",
            "db": f"data/agents/{aid}/state.db",
            "runner_path": "runner.py",
            "python_bin": "/usr/bin/python3",
            "env": {
                "LINEAR_TEAM_NAME": env.get("LINEAR_TEAM_NAME", "Fonyx"),
                "TARGET_REPO_DIR": env.get("TARGET_REPO_DIR", "."),
            },
        },
        "states": {
            "backlog": env.get("LINEAR_STATE_BACKLOG", "Backlog"),
            "todo": env.get("LINEAR_STATE_TODO", "Todo"),
            "analysis_todo": env.get("LINEAR_STATE_ANALYSIS_TODO", "Analysis · Todo"),
            "analysis_in_progress": env.get("LINEAR_STATE_ANALYSIS_IN_PROGRESS", "Analysis · In Progress"),
            "dev_in_progress": env.get("LINEAR_STATE_DEV_IN_PROGRESS", "Dev · In Progress"),
            "review_in_progress": env.get("LINEAR_STATE_REVIEW_IN_PROGRESS", "Review · In Review"),
            "qa_in_testing": env.get("LINEAR_STATE_QA_IN_PROGRESS", "QA · In Testing"),
            "done": env.get("LINEAR_STATE_DONE", "Done"),
        },
        "launchd": {
            "label_prefix": "com.agentctrl",
            "mode": "daemon",
            "keep_alive": True,
        },
    }

    if provider == "cli":
        payload["cli_tool"] = cli_tool
        if cli_command:
            payload["cli_command"] = cli_command

    if task_source_type == "linear":
        payload["task_source"]["team"] = env.get("LINEAR_TEAM_NAME", "Fonyx")
    elif task_source_type == "local":
        payload["task_source"]["path"] = env.get("TASKS_DIR", f"data/agents/{aid}/tasks")

    return payload


def import_legacy_folders(control_plane: Any, project_root: Path, include: list[str] | None = None) -> dict[str, Any]:
    wanted = include or LEGACY_FOLDERS
    imported: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []

    for name in wanted:
        folder = project_root / name
        if not folder.exists() or not folder.is_dir():
            skipped.append({"folder": name, "reason": "missing"})
            continue

        env = _parse_env_file(folder / ".env")
        payload = _build_payload(folder, env)

        try:
            agent = control_plane.upsert_agent(payload)
            imported.append({"folder": name, "agent_id": agent.get("id", name)})
        except Exception as exc:  # noqa: BLE001
            skipped.append({"folder": name, "reason": str(exc)})

    return {
        "ok": True,
        "imported": imported,
        "skipped": skipped,
        "count": len(imported),
    }

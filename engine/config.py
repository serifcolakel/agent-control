"""Engine configuration: AgentConfig dataclass + registry loader."""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ENGINE_ROOT = Path(__file__).resolve().parent
AGENT_CTRL_ROOT = ENGINE_ROOT.parent
PROJECT_ROOT = AGENT_CTRL_ROOT
CONTROL_PLANE_DB = PROJECT_ROOT / "engine" / "data" / "agentctrl.db"
CLI_TOOLS_CONFIG = PROJECT_ROOT / "engine" / "data" / "cli_tools.json"


def _normalize_legacy_relpath(raw: str) -> str:
    value = str(raw or "").strip()
    if value.startswith("agent-ctrl/"):
        return value[len("agent-ctrl/") :]
    return value


def _resolve_project_path(raw: str) -> str:
    value = _normalize_legacy_relpath(raw)
    p = Path(value).expanduser()
    if p.is_absolute():
        return str(p)
    return str((PROJECT_ROOT / p).resolve())


@dataclass
class AgentConfig:
    id: str
    role: str
    emoji: str
    color: str
    enabled: bool
    agent_type: str
    provider: str
    model: str
    timeout_seconds: int
    max_tasks_per_cycle: int
    cooldown_minutes_on_failure: int
    skills: list[str]
    task_source: dict[str, Any]
    states: dict[str, Any]
    runtime: dict[str, Any]
    rooms: dict[str, str]
    # v2 Addition
    instruction: str = ""
    # Linear
    linear_api_key: str = ""
    linear_team_name: str = ""
    # Notification
    telegram_bot_token: str = ""
    telegram_chat_id: str = ""
    # Misc
    target_repo_dir: str = "."
    agent_skip_permissions: bool = True
    start_interval_seconds: int = 0
    launchd: dict[str, Any] = field(default_factory=dict)
    cli_binary_path: str = ""
    git_config: dict[str, Any] = field(default_factory=dict)

    @property
    def lock_path(self) -> str:
        raw = self.runtime.get("lock", f"./{self.id}/.run.lock")
        return _resolve_project_path(raw)

    @property
    def log_path(self) -> str:
        raw = self.runtime.get("log", f"./{self.id}/supervisor.log")
        return _resolve_project_path(raw)

    @property
    def db_path(self) -> str:
        raw = self.runtime.get("db", f"./{self.id}/state.db")
        return _resolve_project_path(raw)

    @property
    def plist_path(self) -> str:
        import platform
        system = platform.system()
        if system == "Darwin":
            default_path = f"~/Library/LaunchAgents/{self.launchd_label}.plist"
        elif system == "Linux":
            default_path = f"~/.config/systemd/user/{self.launchd_label}.service"
        else:
            default_path = f"~/.agentctrl/{self.launchd_label}.xml"
        raw = self.runtime.get("plist") or default_path
        return str(Path(raw).expanduser())

    @property
    def working_dir(self) -> str:
        raw = self.runtime.get("working_dir", ".")
        return _resolve_project_path(raw or ".")

    @property
    def python_bin(self) -> str:
        return self.runtime.get("python_bin", "/usr/bin/python3")

    @property
    def runner_path(self) -> str:
        raw = _normalize_legacy_relpath(self.runtime.get("runner_path", ""))
        if raw:
            p = Path(raw)
            return str(p if p.is_absolute() else (PROJECT_ROOT / p))
        return str(AGENT_CTRL_ROOT / "runner.py")

    @property
    def launchd_label_prefix(self) -> str:
        return str(self.launchd.get("label_prefix", "com.agentctrl")).strip().rstrip(".")

    @property
    def launchd_label(self) -> str:
        explicit = str(self.launchd.get("label", "")).strip()
        if explicit:
            return explicit
        return f"{self.launchd_label_prefix}.{self.id}"

    @property
    def launchd_mode(self) -> str:
        mode = str(self.launchd.get("mode", "")).strip().lower()
        if mode in {"daemon", "service"}:
            return "daemon"
        if mode in {"cron"}:
            return "cron"
        if mode in {"job", "interval"}:
            return "job"
        if self.start_interval_seconds > 0:
            return "job"
        return "daemon"

    @property
    def start_interval(self) -> int:
        raw = self.launchd.get("start_interval")
        if raw is None:
            return int(self.start_interval_seconds or 0)
        try:
            return int(raw)
        except (TypeError, ValueError):
            return 0

    @property
    def cron_expression(self) -> str:
        return str(self.launchd.get("cron_expression", "")).strip()


def load_registry(registry_path: str | None = None) -> list[AgentConfig]:
    """Load all agent configs (DB-first, registry.json fallback), applying env var overrides."""
    data: dict[str, Any] = {"shared": {}, "agents": []}

    # Primary source: control-plane sqlite
    if CONTROL_PLANE_DB.exists():
        try:
            with sqlite3.connect(CONTROL_PLANE_DB) as conn:
                rows = conn.execute("SELECT config_json FROM agents ORDER BY id").fetchall()
                if rows:
                    data["agents"] = [json.loads(r[0]) for r in rows if r and r[0]]
        except Exception:
            logging.warning("Failed to load agents from control plane DB")

    # Fallback: registry.json (legacy compatibility)
    if not data["agents"]:
        if registry_path is None:
            registry_path = str(PROJECT_ROOT / "registry.json")
        path = Path(registry_path)
        if path.exists():
            with open(path, encoding="utf-8") as f:
                data = json.load(f)

    shared = data.get("shared", {})

    def _bool(val: Any, fallback: bool = True) -> bool:
        if isinstance(val, bool):
            return val
        return str(val).lower() in {"1", "true", "yes", "on"}

    configs: list[AgentConfig] = []
    for idx, a in enumerate(data.get("agents", [])):
        # Resolve env vars from .env in working_dir if present
        runtime = a.get("runtime", {})
        working_dir = runtime.get("working_dir", ".")
        env_file = Path(working_dir) / ".env"
        if not env_file.is_absolute():
            env_file = PROJECT_ROOT / working_dir / ".env"
        if env_file.exists():
            _load_env_file(str(env_file))

        agent_id = a.get("id", f"agent-{idx}")
        configs.append(AgentConfig(
            id=agent_id,
            role=a.get("role", agent_id),
            emoji=a.get("emoji", "🤖"),
            color=a.get("color", "#6366f1"),
            enabled=a.get("enabled", True),
            agent_type=a.get("type", "analyst"),
            provider=a.get("provider", "claude"),
            model=a.get("model", "haiku"),
            timeout_seconds=a.get("timeout_seconds", 900),
            max_tasks_per_cycle=a.get("max_tasks_per_cycle", 1),
            cooldown_minutes_on_failure=a.get("cooldown_minutes_on_failure", 20),
            skills=a.get("skills", []),
            task_source=a.get("task_source", {}),
            states=a.get("states", {}),
            runtime=runtime,
            rooms=a.get("rooms", {}),
            instruction=a.get("instruction", ""),
            linear_api_key=os.getenv("LINEAR_API_KEY", ""),
            linear_team_name=os.getenv("LINEAR_TEAM_NAME", ""),
            telegram_bot_token=os.getenv("TELEGRAM_BOT_TOKEN", ""),
            telegram_chat_id=os.getenv("TELEGRAM_CHAT_ID", ""),
            target_repo_dir=os.getenv("TARGET_REPO_DIR", "."),
            agent_skip_permissions=_bool(os.getenv("AGENT_SKIP_PERMISSIONS", "true")),
            start_interval_seconds=a.get("start_interval_seconds", 0),
            launchd=a.get("launchd", {}),
            cli_binary_path=a.get("cli_binary_path", ""),
            git_config=a.get("git_config", {}),
        ))

    return configs


def load_agent_config(agent_id: str, registry_path: str | None = None) -> AgentConfig:
    configs = load_registry(registry_path)
    for cfg in configs:
        if cfg.id.lower() == agent_id.lower():
            return cfg
    available = [c.id for c in configs]
    raise ValueError(f"Agent '{agent_id}' not found in registry. Available: {available}")


_environ_lock = threading.Lock()

def _load_env_file(path: str) -> None:
    with open(path, encoding="utf-8") as f:
        entries: list[tuple[str, str]] = []
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, val = line.split("=", 1)
                key = key.strip()
                if key not in os.environ:
                    entries.append((key, val.strip().strip('"').strip("'")))
    if entries:
        with _environ_lock:
            for key, val in entries:
                if key not in os.environ:
                    os.environ[key] = val

def get_cli_tools() -> list[dict[str, str]]:
    if not CLI_TOOLS_CONFIG.exists():
        default_tools = [
            {"id": "codex", "name": "Codex", "default_command": 'cat "{prompt_file}" | codex exec {model_arg} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -', "models_command": "codex debug models"},
            {"id": "claude", "name": "Claude", "default_command": 'cat "{prompt_file}" | claude --print {model_arg} --dangerously-skip-permissions'},
            {"id": "gemini", "name": "Gemini", "default_command": 'cat "{prompt_file}" | gemini {model_arg}'},
            {"id": "opencode", "name": "OpenCode", "default_command": 'cat "{prompt_file}" | opencode run --pure --dangerously-skip-permissions', "models_command": "opencode models"},
            {"id": "copilot", "name": "Copilot", "default_command": 'cat "{prompt_file}" | copilot {model_arg}'}
        ]
        CLI_TOOLS_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        with open(CLI_TOOLS_CONFIG, "w", encoding="utf-8") as f:
            json.dump(default_tools, f, indent=2)
        return default_tools

    try:
        with open(CLI_TOOLS_CONFIG, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        logging.warning("Failed to load CLI tools config from %s", CLI_TOOLS_CONFIG)
        return []

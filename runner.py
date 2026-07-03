#!/usr/bin/env python3
"""
Agent Control Generic Agent Runner
Usage:
  python runner.py --agent analyst
  python runner.py --agent reviewer
  python runner.py --agent analyst --discovery
  python runner.py --agent analyst --install
  python runner.py --agent analyst --uninstall
  python runner.py --list
"""
from __future__ import annotations

import argparse
import logging
import os
import json
import re
import signal
import sqlite3
import sys
import time
from datetime import datetime
from pathlib import Path

AGENT_CTRL_ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = AGENT_CTRL_ROOT

sys.path.insert(0, str(AGENT_CTRL_ROOT))

from engine.config import AgentConfig, load_agent_config, load_registry, _load_env_file
from engine.hooks import HookRunner
from engine.lockfile import LockFile
from engine.memory import MemoryStore
from engine.models import MemoryContext, Task
from engine.notifications import send_telegram_message
from engine.orchestrator import Orchestrator
from engine.strategies import PromptManager
from engine.tracker_base import TrackerAdapter
from engine.tracker_local import LocalTrackerAdapter


_SHUTTING_DOWN = False
RUNNER_DEFAULTS = {
    "provider_model": "haiku",
    "tracker_source": "local",
    "target_repo_dir": ".",
    "tasks_dir_template": "data/agents/{agent_id}/tasks",
}


def signal_handler(sig: int, frame: object | None) -> None:
    global _SHUTTING_DOWN
    if _SHUTTING_DOWN:
        return
    _SHUTTING_DOWN = True
    logging.info("Signal %s received. Shutting down...", sig)
    raise SystemExit(0)

# Re-register handlers with one-shot shutdown behavior.
signal.signal(signal.SIGTERM, signal_handler)
signal.signal(signal.SIGINT, signal_handler)


# ── Provider factory ─────────────────────────────────────────────────────────

def build_provider(cfg: AgentConfig) -> object:
    from engine.provider_noop import NoopProviderAdapter

    t = cfg.provider
    if t == "claude":
        from engine.provider_claude import ClaudeProviderAdapter
        claude_model = (
            cfg.model
            or os.getenv("PROVIDER_MODEL")
            or os.getenv("AGENT_MODEL")
            or RUNNER_DEFAULTS["provider_model"]
        ).strip()
        return ClaudeProviderAdapter(
            model=claude_model,
            timeout_seconds=cfg.timeout_seconds,
            dangerously_skip_permissions=cfg.agent_skip_permissions,
            target_repo_dir=cfg.target_repo_dir,
        )
    if t == "cli":
        from engine.provider_cli import CliProviderAdapter
        return CliProviderAdapter(
            command_template=os.getenv("AGENT_CLI_COMMAND", ""),
            timeout_seconds=cfg.timeout_seconds,
            target_repo_dir=cfg.target_repo_dir,
        )
    return NoopProviderAdapter()


# ── Tracker factory ──────────────────────────────────────────────────────────

def build_tracker(cfg: AgentConfig) -> TrackerAdapter:
    source_cfg = cfg.task_source or {}
    source = source_cfg.get("type", RUNNER_DEFAULTS["tracker_source"])
    source = str(source).strip().lower()

    if source == "none" or not source:
        from engine.tracker_base import NoopTrackerAdapter
        return NoopTrackerAdapter()

    if source == "local":
        states: dict[str, object] = dict(source_cfg.get("states") or {})
        tasks_dir = (
            source_cfg.get("path")
            or ((cfg.runtime or {}).get("env") or {}).get("TASKS_DIR")
            or RUNNER_DEFAULTS["tasks_dir_template"].format(agent_id=cfg.id)
        )
        tasks_path = Path(str(tasks_dir)).expanduser()
        if not tasks_path.is_absolute():
            tasks_path = AGENT_CTRL_ROOT / tasks_path
        return LocalTrackerAdapter(tasks_dir=str(tasks_path), states=states)

    if source == "github":
        from engine.tracker_github import GitHubTrackerAdapter

        repo = source_cfg.get("repo", "").strip()
        if not repo:
            raise ValueError("GitHub task source requires 'repo' (owner/repo) in task_source config")
        token = source_cfg.get("token") or os.environ.get("GITHUB_TOKEN", "")
        return GitHubTrackerAdapter(repo=repo, token=token)

    raise ValueError(f"Unsupported task source: {source}")


# ── Logging setup ─────────────────────────────────────────────────────────────

def setup_logging(log_path: str, log_format: str = "plain") -> None:
    Path(log_path).parent.mkdir(parents=True, exist_ok=True)
    formatter: logging.Formatter
    if log_format == "json":
        class JsonFormatter(logging.Formatter):
            def format(self, record: logging.LogRecord) -> str:
                return json.dumps({
                    "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
                    "level": record.levelname,
                    "logger": record.name,
                    "message": record.getMessage(),
                    "module": record.module,
                    "func": record.funcName,
                    "line": record.lineno,
                }, ensure_ascii=False)
        formatter = JsonFormatter()
    else:
        formatter = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    handler = logging.FileHandler(log_path)
    handler.setFormatter(formatter)
    stream = logging.StreamHandler()
    stream.setFormatter(formatter)
    logging.basicConfig(
        level=logging.INFO,
        handlers=[handler, stream],
        force=True,
    )


# ── Plist management ─────────────────────────────────────────────────────────

def install_agent(cfg: AgentConfig) -> None:
    from engine.plist import render_plist
    from engine.launchd import bootstrap, write_plist

    label = cfg.launchd_label
    plist_path = write_plist(cfg.plist_path, render_plist(cfg))
    bootstrap(str(plist_path), label)
    logging.info("Installed and bootstrapped: %s (%s)", cfg.id, plist_path)


def uninstall_agent(cfg: AgentConfig) -> None:
    from engine.launchd import bootout

    label = cfg.launchd_label
    plist_path = Path(cfg.plist_path)
    if plist_path.exists():
        bootout(label)
        plist_path.unlink()
    logging.info("Uninstalled: %s", cfg.id)


# ── Run loop ─────────────────────────────────────────────────────────────────

def _ensure_working_directory(cfg: AgentConfig) -> None:
    """Ensure the target repository directory exists, cloning it if a git repository is configured."""
    target_dir = cfg.target_repo_dir or cfg.working_dir or "."
    target_path = Path(target_dir)
    if not target_path.is_absolute():
        target_path = PROJECT_ROOT / target_path

    repo_url = cfg.git_config.get("repo") if (hasattr(cfg, "git_config") and cfg.git_config) else None
    if repo_url and not target_path.exists():
        from engine.git_utils import clone_and_checkout_repo
        branch = cfg.git_config.get("branch", "main") if cfg.git_config else "main"
        logging.info("[%s] Target directory %s does not exist. Auto-cloning repository %s (branch: %s)...", cfg.id, target_dir, repo_url, branch)
        res = clone_and_checkout_repo(repo_url, branch, str(target_path))
        if not res.get("ok"):
            logging.error("[%s] Auto-clone failed: %s", cfg.id, res.get("error"))

    if not target_path.exists():
        logging.info("[%s] Target directory %s does not exist. Creating it...", cfg.id, target_dir)
        try:
            target_path.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            logging.error("[%s] Failed to create target directory %s: %s", cfg.id, target_dir, e)


def _setup_agent_env(cfg: AgentConfig) -> None:
    """Common environment setup shared by run_agent and run_agent_once."""
    _ensure_working_directory(cfg)
    env_file = PROJECT_ROOT / cfg.working_dir / ".env"
    if env_file.exists():
        _load_env_file(str(env_file))
    _load_control_plane_env(cfg.id)
    _apply_prompt_runtime_config(cfg)
    _apply_runtime_env(cfg)
    if "TARGET_REPO_DIR" not in os.environ:
        os.environ["TARGET_REPO_DIR"] = cfg.working_dir
    cfg.linear_api_key = os.getenv("LINEAR_API_KEY", cfg.linear_api_key)
    cfg.linear_team_name = os.getenv("LINEAR_TEAM_NAME", cfg.linear_team_name)
    cfg.target_repo_dir = os.getenv("TARGET_REPO_DIR", cfg.target_repo_dir)


def _build_orchestrator_components(cfg: AgentConfig, log_format: str = "plain"
                                   ) -> tuple[LockFile, MemoryStore, Orchestrator]:
    """Acquire lock and build runtime components for an agent run."""
    setup_logging(cfg.log_path, log_format=log_format)
    lock = LockFile(cfg.lock_path)
    if not lock.acquire():
        logging.info("[%s] Another cycle is active; skipping.", cfg.id)
        return lock, None, None
    Path(cfg.db_path).parent.mkdir(parents=True, exist_ok=True)
    memory = MemoryStore(cfg.db_path)
    tracker = build_tracker(cfg)
    provider = build_provider(cfg)
    runtime_env = (cfg.runtime or {}).get("env") or {}
    hook_runner = HookRunner(
        db_path=PROJECT_ROOT / "engine" / "data" / "agentctrl.db",
        agent_id=cfg.id,
        working_dir=cfg.target_repo_dir or cfg.working_dir or ".",
        agent_env=runtime_env,
    )
    orchestrator = Orchestrator(
        agent_id=cfg.id,
        agent_type=cfg.agent_type,
        agent_config=cfg.__dict__,
        tracker=tracker,
        provider=provider,
        memory=memory,
        max_tasks_per_cycle=cfg.max_tasks_per_cycle,
        cooldown_minutes_on_failure=cfg.cooldown_minutes_on_failure,
        target_repo_dir=cfg.target_repo_dir,
        hook_runner=hook_runner,
    )
    return lock, memory, orchestrator


def _execute_preflight_check(cfg: AgentConfig, memory: MemoryStore, orchestrator: Orchestrator) -> bool:
    if cfg.provider not in ("cli", "claude"):
        return True

    logging.info("[%s] Running pre-flight check for provider: %s", cfg.id, cfg.provider)
    try:
        res = orchestrator.provider.preflight_check()
        if res.status != "completed":
            err_msg = res.summary or "CLI execution failed."
            logging.error("[%s] Pre-flight check failed: %s", cfg.id, err_msg)

            # Record task_blocked event in DB
            memory.record_event(cfg.id, "task_blocked", "PREFLIGHT", f"CLI check failed: {err_msg}")

            # Send Telegram
            try:
                status_emoji = "⚠️" if res.status == "blocked" else "❌"
                send_telegram_message(
                    f"{status_emoji} *{cfg.id} BLOCKED*\n\nPre-flight check failed: {err_msg}"
                )
            except Exception as tlg_exc:
                logging.warning("[%s] Telegram notify failed: %s", cfg.id, tlg_exc)
            return False
    except Exception as exc:
        err_msg = f"Pre-flight exception: {exc}"
        logging.error("[%s] %s", cfg.id, err_msg)
        memory.record_event(cfg.id, "task_blocked", "PREFLIGHT", f"CLI check failed: {err_msg}")
        try:
            send_telegram_message(f"❌ *{cfg.id} BLOCKED*\n\n{err_msg}")
        except Exception as tlg_exc:
            logging.warning("[%s] Telegram notify failed: %s", cfg.id, tlg_exc)
        return False
    return True


def run_agent(cfg: AgentConfig, discovery: bool = False, log_format: str = "plain") -> None:
    _setup_agent_env(cfg)
    lock, memory, orchestrator = _build_orchestrator_components(cfg, log_format=log_format)
    if not orchestrator:
        return

    # Perform pre-flight check (retry loop)
    while not discovery and not _execute_preflight_check(cfg, memory, orchestrator):
        logging.warning("[%s] Node pre-flight check failed (blocked). Sleeping for 60 minutes before retrying check.", cfg.id)
        if memory:
            memory.close()
        lock.release()
        time.sleep(3600)
        lock, memory, orchestrator = _build_orchestrator_components(cfg, log_format=log_format)
        if not orchestrator:
            return

    try:
        if discovery:
            orchestrator.run_discovery()
            return

        logging.info("[%s] Starting continuous polling loop.", cfg.id)
        while True:
            try:
                # Run pre-hook gate at the start of each cycle iteration.
                # If blocked (e.g. no bug issues to work on), sleep and retry later
                # instead of exiting — keeps the agent alive for launchd services.
                if not discovery and not orchestrator.check_cycle_gate():
                    logging.info("[%s] Pre-hook blocked; sleeping before retry.", cfg.id)
                    idle_sleep = cfg.start_interval_seconds if cfg.start_interval_seconds > 0 else 60
                    time.sleep(max(idle_sleep, 1))
                    continue

                count = orchestrator.run_cycle()
                if cfg.launchd_mode == "cron" and cfg.cron_expression:
                    from engine.cron import next_run
                    next_dt = next_run(cfg.cron_expression)
                    if next_dt:
                        sleep_secs = max(int((next_dt - datetime.now()).total_seconds()), 1)
                        logging.info("[%s] Cron: next run at %s (sleeping %ds)", cfg.id, next_dt, sleep_secs)
                        time.sleep(sleep_secs)
                    else:
                        time.sleep(3600)
                else:
                    idle_sleep = cfg.start_interval_seconds if cfg.start_interval_seconds > 0 else 60
                    time.sleep(max(idle_sleep, 1))
            except Exception as exc:
                logging.error("[%s] Loop error: %s", cfg.id, exc)
                try:
                    send_telegram_message(
                        f"🚨 *{cfg.role} Loop Error*\n\n`{str(exc)[:300]}`"
                    )
                except Exception as tlg_exc:
                    logging.warning("[%s] Telegram notify failed: %s", cfg.id, tlg_exc)
                time.sleep(30)
    finally:
        if memory:
            memory.close()
        lock.release()


def run_agent_once(cfg: AgentConfig, discovery: bool = False, log_format: str = "plain") -> int:
    _setup_agent_env(cfg)
    lock, memory, orchestrator = _build_orchestrator_components(cfg, log_format=log_format)
    if not orchestrator:
        return 0

    try:
        if not discovery and not orchestrator.check_cycle_gate():
            logging.info("[%s] Pre-hook blocked. Exiting.", cfg.id)
            return 0
        if not discovery and not _execute_preflight_check(cfg, memory, orchestrator):
            logging.warning("[%s] Node pre-flight check failed (blocked) during run_agent_once.", cfg.id)
            return 0
        return orchestrator.run_discovery() if discovery else orchestrator.run_cycle()
    finally:
        if memory:
            memory.close()
        lock.release()


def validate_provider_once(cfg: AgentConfig, cli_tool: str = "", log_format: str = "plain") -> int:
    env_file = PROJECT_ROOT / cfg.working_dir / ".env"
    if env_file.exists():
        _load_env_file(str(env_file))

    _load_control_plane_env(cfg.id)
    _apply_prompt_runtime_config(cfg)
    _apply_runtime_env(cfg)

    cfg.target_repo_dir = os.getenv(
        "TARGET_REPO_DIR",
        cfg.target_repo_dir or cfg.working_dir or RUNNER_DEFAULTS["target_repo_dir"],
    )
    _ensure_working_directory(cfg)
    os.environ["TARGET_REPO_DIR"] = cfg.target_repo_dir

    # Keep validation runs non-interactive like production loops.
    os.environ.setdefault("CI", "1")
    os.environ.setdefault("GIT_TERMINAL_PROMPT", "0")
    os.environ.setdefault("GH_PROMPT_DISABLED", "1")

    if cfg.provider == "cli" and cli_tool:
        from engine.control_plane import _default_cli_command

        selected_tool = cli_tool.strip().lower()
        os.environ["AGENT_CLI_TOOL"] = selected_tool
        os.environ["AGENT_CLI_COMMAND"] = _default_cli_command(selected_tool, cfg.model)

    setup_logging(cfg.log_path, log_format=log_format)
    provider = build_provider(cfg)
    prompt_manager = PromptManager()
    task = Task(
        id="provider-validation",
        identifier="PROVIDER-VALIDATION",
        title=f"Provider validation ({cfg.provider})",
        description=prompt_manager.validation_description(cfg.__dict__, cfg.provider),
        priority=1,
        state_name="Validation",
        url="",
    )
    context = MemoryContext(task_id=task.id, recent_events=[], recent_handoffs=[])
    prompt = prompt_manager.validation_prompt(cfg.__dict__) or prompt_manager.build_prompt(task, context, cfg.__dict__)
    result = provider.run(task, context, prompt)
    print(
        json.dumps(
            {
                "agent": cfg.id,
                "provider": cfg.provider,
                "cli_tool": os.getenv("AGENT_CLI_TOOL", ""),
                "status": result.status,
                "summary": result.summary,
                "payload": result.payload,
                "raw_output": result.raw_output,
                "run_meta": result.run_meta,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0 if result.status == "completed" else 2


def _apply_runtime_env(cfg: AgentConfig) -> None:
    runtime_env = (cfg.runtime or {}).get("env") or {}
    if isinstance(runtime_env, dict):
        for key, value in runtime_env.items():
            # Runtime env coming from Control Plane must override stale process env
            # (especially in launchd services) for repo/token/path settings.
            os.environ[str(key)] = str(value)


def _extract_prompt_config(raw_prompt: str) -> tuple[str, dict]:
    if not raw_prompt:
        return "", {}
    pattern = re.compile(
        r"```agentctrl-config\s*(\{.*?\})\s*```",
        flags=re.DOTALL | re.IGNORECASE,
    )
    match = pattern.search(raw_prompt)
    if not match:
        return raw_prompt, {}
    try:
        cfg_blob = json.loads(match.group(1))
        if not isinstance(cfg_blob, dict):
            cfg_blob = {}
    except Exception as exc:
        logging.warning("_extract_prompt_config: failed to parse JSON config block: %s", exc)
        cfg_blob = {}
    cleaned = (raw_prompt[: match.start()] + raw_prompt[match.end() :]).strip()
    return cleaned, cfg_blob


def _deep_merge_dict(dst: dict, src: dict) -> dict:
    out = dict(dst)
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge_dict(out[k], v)
        else:
            out[k] = v
    return out


def _apply_prompt_runtime_config(cfg: AgentConfig) -> None:
    raw_prompt = os.getenv("AGENT_PROMPT_OVERRIDE", "")
    cleaned_prompt, prompt_cfg = _extract_prompt_config(raw_prompt)
    if cleaned_prompt:
        os.environ["AGENT_PROMPT_OVERRIDE"] = cleaned_prompt
        cfg.instruction = cleaned_prompt
    if not prompt_cfg:
        return

    scalar_fields = (
        "provider",
        "model",
        "instruction",
        "target_repo_dir",
        "linear_api_key",
        "linear_team_name",
    )
    int_fields = ("timeout_seconds", "max_tasks_per_cycle", "cooldown_minutes_on_failure", "start_interval_seconds")
    bool_fields = ("enabled", "agent_skip_permissions")
    dict_fields = ("task_source", "states", "runtime", "rooms", "launchd")
    list_fields = ("skills",)

    for field in scalar_fields:
        if field in prompt_cfg:
            setattr(cfg, field, str(prompt_cfg[field]))
    for field in int_fields:
        if field in prompt_cfg:
            try:
                setattr(cfg, field, int(prompt_cfg[field]))
            except Exception as int_exc:
                logging.warning("_apply_prompt_runtime_config: invalid int for %s: %s", field, int_exc)
    for field in bool_fields:
        if field in prompt_cfg:
            setattr(cfg, field, bool(prompt_cfg[field]))
    for field in list_fields:
        if field in prompt_cfg and isinstance(prompt_cfg[field], list):
            setattr(cfg, field, prompt_cfg[field])
    for field in dict_fields:
        if field in prompt_cfg and isinstance(prompt_cfg[field], dict):
            current = getattr(cfg, field, {}) or {}
            setattr(cfg, field, _deep_merge_dict(current, prompt_cfg[field]))


def _load_control_plane_env(agent_id: str) -> None:
    db_path = AGENT_CTRL_ROOT / "engine" / "data" / "agentctrl.db"
    if not db_path.exists():
        return
    try:
        with sqlite3.connect(db_path) as conn:
            for table in ("settings", "secrets"):
                try:
                    rows = conn.execute(f"SELECT key, value FROM {table}").fetchall()
                except sqlite3.OperationalError:
                    continue
                for key, value in rows:
                    os.environ.setdefault(str(key), str(value))
            try:
                row = conn.execute("SELECT prompt FROM agents WHERE lower(id)=lower(?)", (agent_id,)).fetchone()
            except sqlite3.OperationalError:
                row = None
            if row and row[0]:
                os.environ.setdefault("AGENT_PROMPT_OVERRIDE", str(row[0]))
    except sqlite3.Error as exc:
        logging.warning("Could not load control-plane env: %s", exc)


# ── CLI ───────────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="Agent Control Generic Agent Runner")
    parser.add_argument("--agent", "-a", help="Agent ID (from control plane DB or registry.json)")
    parser.add_argument("--list", action="store_true", help="List all registered agents")
    parser.add_argument("--discovery", action="store_true", help="Run PO discovery cycle")
    parser.add_argument("--install", action="store_true", help="Install launchd plist and start agent")
    parser.add_argument("--uninstall", action="store_true", help="Stop agent and remove plist")
    parser.add_argument("--once", action="store_true", help="Run one cycle and exit")
    parser.add_argument("--validate-provider", action="store_true", help="Run provider smoke validation and exit")
    parser.add_argument("--provider", choices=["cli", "claude", "noop"], help="Override provider for validation")
    parser.add_argument("--cli-tool", choices=["codex", "claude", "gemini", "opencode", "copilot"], help="Override CLI tool for provider validation")
    parser.add_argument("--registry", default=None, help="Path to registry.json")
    parser.add_argument("--log-format", default="plain", choices=["plain", "json"], help="Output log format (plain or json)")
    args = parser.parse_args()

    if args.list:
        configs = load_registry(args.registry)
        logging.info("\n%-12s %-18s %-12s %-10s %s", 'ID', 'Role', 'Type', 'Provider', 'Enabled')
        logging.info("%s", "─" * 60)
        for c in configs:
            status = "✓" if c.enabled else "✗"
            logging.info("%-12s %-18s %-12s %-10s %s", c.id, c.role, c.agent_type, c.provider, status)
        logging.info("")
        return

    if not args.agent:
        parser.print_help()
        sys.exit(1)

    cfg = load_agent_config(args.agent, args.registry)

    if args.install:
        install_agent(cfg)
        return
    if args.uninstall:
        uninstall_agent(cfg)
        return
    if args.once:
        run_agent_once(cfg, discovery=args.discovery, log_format=args.log_format)
        return
    if args.validate_provider:
        if args.provider:
            cfg.provider = args.provider
        raise SystemExit(validate_provider_once(cfg, cli_tool=args.cli_tool or "", log_format=args.log_format))

    run_agent(cfg, discovery=args.discovery, log_format=args.log_format)


if __name__ == "__main__":
    main()

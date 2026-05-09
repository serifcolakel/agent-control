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
import subprocess
import sys
import time
from pathlib import Path

AGENT_CTRL_ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = AGENT_CTRL_ROOT

sys.path.insert(0, str(AGENT_CTRL_ROOT))

from engine.config import AgentConfig, load_agent_config, load_registry, _load_env_file
from engine.lockfile import LockFile
from engine.memory import MemoryStore
from engine.models import MemoryContext, Task
from engine.notifications import send_telegram_message
from engine.orchestrator import Orchestrator
from engine.tracker_base import TrackerAdapter
from engine.tracker_github import GitHubTrackerAdapter
from engine.tracker_linear import LinearStates, LinearTrackerAdapter
from engine.tracker_local import LocalTrackerAdapter


_SHUTTING_DOWN = False
RUNNER_DEFAULTS = {
    "provider_model": "haiku",
    "tracker_source": "local",
    "target_repo_dir": ".",
    "tasks_dir_template": "data/agents/{agent_id}/tasks",
}


def signal_handler(sig, frame):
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

def build_provider(cfg: AgentConfig):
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
    if t == "openai":
        from engine.provider_openai import OpenAIProviderAdapter
        return OpenAIProviderAdapter(model=cfg.model)
    return NoopProviderAdapter()


# ── Tracker factory ──────────────────────────────────────────────────────────

def build_tracker(cfg: AgentConfig) -> TrackerAdapter:
    source_cfg = cfg.task_source or {}
    source = source_cfg.get("type", RUNNER_DEFAULTS["tracker_source"])
    source = str(source).strip().lower()

    if source == "local":
        tasks_dir = (
            source_cfg.get("path")
            or ((cfg.runtime or {}).get("env") or {}).get("TASKS_DIR")
            or RUNNER_DEFAULTS["tasks_dir_template"].format(agent_id=cfg.id)
        )
        tasks_path = Path(str(tasks_dir)).expanduser()
        if not tasks_path.is_absolute():
            tasks_path = AGENT_CTRL_ROOT / tasks_path
        return LocalTrackerAdapter(tasks_dir=str(tasks_path))

    if source == "github":
        merged_states: dict[str, object] = {
            "trigger": ["po-ready"],
            "in_progress": "dev-in-progress",
            "next_state": "dev-done",
            "done_label": "dev-done",
            "requeue_state": "po-ready",
        }
        source_states = source_cfg.get("states")
        if isinstance(source_states, dict):
            merged_states.update(source_states)
        # Preserve explicit source-level overrides, but do not leak Linear defaults
        # into GitHub issue workflows.
        repo = (
            source_cfg.get("repo")
            or ((cfg.runtime or {}).get("env") or {}).get("GITHUB_REPO")
            or os.getenv("AGENT_CTRL_GITHUB_REPO")
            or os.getenv("GITHUB_REPO")
        )
        token = (
            source_cfg.get("token")
            or ((cfg.runtime or {}).get("env") or {}).get("GITHUB_TOKEN")
            or os.getenv("GITHUB_TOKEN")
        )
        return GitHubTrackerAdapter(repo=repo or "", token=token or "", states=merged_states)

    merged_states = dict(cfg.states or {})
    source_states = source_cfg.get("states")
    if isinstance(source_states, dict):
        merged_states.update(source_states)
    s = merged_states
    linear_api_key = (
        source_cfg.get("api_key")
        or ((cfg.runtime or {}).get("env") or {}).get("LINEAR_API_KEY")
        or cfg.linear_api_key
    )
    linear_team_name = (
        source_cfg.get("team")
        or ((cfg.runtime or {}).get("env") or {}).get("LINEAR_TEAM_NAME")
        or cfg.linear_team_name
    )
    return LinearTrackerAdapter(
        api_key=linear_api_key,
        team_name=linear_team_name,
        states=LinearStates(
            backlog=s.get("backlog", ""),
            todo=s.get("todo", ""),
            analysis_todo=s.get("analysis_todo", ""),
            analysis_in_progress=s.get("analysis_in_progress", ""),
            dev_in_progress=s.get("dev_in_progress", ""),
            review_in_progress=s.get("review_in_progress", ""),
            qa_in_testing=s.get("qa_in_testing", ""),
            done=s.get("done", ""),
            label_analysis_in_progress=s.get("label_analysis_in_progress", ""),
            label_analysis_done=s.get("label_analysis_done", ""),
            label_dev_done=s.get("label_dev_done", ""),
            label_review_done=s.get("label_review_done", ""),
            label_qa_done=s.get("label_qa_done", ""),
            label_done=s.get("label_done", ""),
            trigger=s.get("trigger"),
            in_progress_state=s.get("in_progress"),
            in_progress_label=s.get("in_progress_label"),
            next_state=s.get("next_state"),
            done_label=s.get("done_label"),
            required_label_ids=s.get("required_label_ids"),
            required_assignee_id=s.get("required_assignee_id"),
        ),
    )


# ── Logging setup ─────────────────────────────────────────────────────────────

def setup_logging(log_path: str) -> None:
    Path(log_path).parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[
            logging.FileHandler(log_path),
            logging.StreamHandler(),
        ],
        force=True,
    )


# ── Plist management ─────────────────────────────────────────────────────────

def install_agent(cfg: AgentConfig) -> None:
    from engine.plist import render_plist
    from engine.launchd import bootstrap, write_plist

    label = cfg.launchd_label
    plist_path = write_plist(cfg.plist_path, render_plist(cfg))
    bootstrap(str(plist_path), label)
    print(f"Installed and bootstrapped: {cfg.id} ({plist_path})")


def uninstall_agent(cfg: AgentConfig) -> None:
    from engine.launchd import bootout

    label = cfg.launchd_label
    plist_path = Path(cfg.plist_path)
    if plist_path.exists():
        bootout(label)
        plist_path.unlink()
    print(f"Uninstalled: {cfg.id}")


# ── Run loop ─────────────────────────────────────────────────────────────────

def run_agent(cfg: AgentConfig, discovery: bool = False) -> None:
    # Load env from agent working dir
    env_file = PROJECT_ROOT / cfg.working_dir / ".env"
    if env_file.exists():
        _load_env_file(str(env_file))

    _load_control_plane_env(cfg.id)
    _apply_prompt_runtime_config(cfg)
    _apply_runtime_env(cfg)
    if "TARGET_REPO_DIR" not in os.environ:
        os.environ["TARGET_REPO_DIR"] = cfg.working_dir

    # Re-read env-overridden values
    cfg.linear_api_key = os.getenv("LINEAR_API_KEY", cfg.linear_api_key)
    cfg.linear_team_name = os.getenv("LINEAR_TEAM_NAME", cfg.linear_team_name)
    cfg.target_repo_dir = os.getenv("TARGET_REPO_DIR", cfg.target_repo_dir)

    setup_logging(cfg.log_path)

    lock = LockFile(cfg.lock_path)
    if not lock.acquire():
        logging.info("[%s] Another cycle is active; skipping.", cfg.id)
        return

    memory = None
    try:
        Path(cfg.db_path).parent.mkdir(parents=True, exist_ok=True)
        memory = MemoryStore(cfg.db_path)
        tracker = build_tracker(cfg)
        provider = build_provider(cfg)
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
        )

        if discovery:
            orchestrator.run_discovery()
            return

        logging.info("[%s] Starting continuous polling loop.", cfg.id)
        while True:
            try:
                count = orchestrator.run_cycle()
                time.sleep(10 if count > 0 else 60)
            except Exception as exc:
                logging.error("[%s] Loop error: %s", cfg.id, exc)
                try:
                    send_telegram_message(
                        f"🚨 *{cfg.role} Döngü Hatası*\n\n`{str(exc)[:300]}`"
                    )
                except Exception:
                    pass
                time.sleep(30)
    finally:
        if memory:
            memory.close()
        lock.release()


def run_agent_once(cfg: AgentConfig, discovery: bool = False) -> int:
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

    setup_logging(cfg.log_path)

    lock = LockFile(cfg.lock_path)
    if not lock.acquire():
        logging.info("[%s] Another cycle is active; skipping.", cfg.id)
        return 0

    memory = None
    try:
        Path(cfg.db_path).parent.mkdir(parents=True, exist_ok=True)
        memory = MemoryStore(cfg.db_path)
        tracker = build_tracker(cfg)
        provider = build_provider(cfg)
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
        )
        return orchestrator.run_discovery() if discovery else orchestrator.run_cycle()
    finally:
        if memory:
            memory.close()
        lock.release()


def validate_provider_once(cfg: AgentConfig, cli_tool: str = "") -> int:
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

    setup_logging(cfg.log_path)
    provider = build_provider(cfg)
    task = Task(
        id="provider-validation",
        identifier="PROVIDER-VALIDATION",
        title=f"Provider validation ({cfg.provider})",
        description=(
            "Validate provider execution path only. Return compact structured result.\n"
            "If command/session works, indicate success and include runtime metadata "
            "(session id, model, provider, sandbox, workdir) when available."
        ),
        priority=1,
        state_name="Validation",
        url="",
    )
    context = MemoryContext(task_id=task.id, recent_events=[], recent_handoffs=[])
    prompt = (
        "You are running provider validation.\n"
        "Reply with JSON object: "
        '{"status":"success|blocked|failed","summary":"...","blockers":[],"next_action":"..."}.\n'
        "Set status=blocked for environment/auth/permission blockers.\n"
    )
    result = provider.run(task, context, prompt)
    print(
        json.dumps(
            {
                "agent": cfg.id,
                "provider": cfg.provider,
                "cli_tool": os.getenv("AGENT_CLI_TOOL", ""),
                "status": result.status,
                "summary": result.summary,
                "blockers": result.blockers,
                "next_action": result.next_action,
                "run_meta": result.run_meta,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0 if result.status == "success" else 2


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
    except Exception:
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
            except Exception:
                pass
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
    parser.add_argument("--agent", "-a", help="Agent ID (from registry.json)")
    parser.add_argument("--list", action="store_true", help="List all registered agents")
    parser.add_argument("--discovery", action="store_true", help="Run PO discovery cycle")
    parser.add_argument("--install", action="store_true", help="Install launchd plist and start agent")
    parser.add_argument("--uninstall", action="store_true", help="Stop agent and remove plist")
    parser.add_argument("--once", action="store_true", help="Run one cycle and exit")
    parser.add_argument("--validate-provider", action="store_true", help="Run provider smoke validation and exit")
    parser.add_argument("--provider", choices=["cli", "claude", "openai", "noop"], help="Override provider for validation")
    parser.add_argument("--cli-tool", choices=["codex", "claude", "gemini", "opencode"], help="Override CLI tool for provider validation")
    parser.add_argument("--registry", default=None, help="Path to registry.json")
    args = parser.parse_args()

    if args.list:
        configs = load_registry(args.registry)
        print(f"\n{'ID':<12} {'Role':<18} {'Type':<12} {'Provider':<10} {'Enabled'}")
        print("─" * 60)
        for c in configs:
            status = "✓" if c.enabled else "✗"
            print(f"{c.id:<12} {c.role:<18} {c.agent_type:<12} {c.provider:<10} {status}")
        print()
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
        run_agent_once(cfg, discovery=args.discovery)
        return
    if args.validate_provider:
        if args.provider:
            cfg.provider = args.provider
        raise SystemExit(validate_provider_once(cfg, cli_tool=args.cli_tool or ""))

    run_agent(cfg, discovery=args.discovery)


if __name__ == "__main__":
    main()

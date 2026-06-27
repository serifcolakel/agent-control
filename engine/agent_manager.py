from __future__ import annotations

import logging
import os
import platform
import signal
import sqlite3
import shutil
import subprocess
import threading
import time
from contextlib import suppress
from pathlib import Path
from typing import Any

from engine.config import load_agent_config
from engine.launchd import bootstrap, bootout, write_plist
from engine.notifications import send_telegram_message
from engine.office_engine import OfficeEngine
from engine.office_registry import dashboard_agents
from engine.plist import render_plist
from engine.sysinfo import get_managed_services, invalidate_services_cache


def _terminate_process_group(proc: subprocess.Popen, graceful_only: bool = False) -> None:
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
        logging.warning("AgentManager: terminate process group error for pid %s: %s", proc.pid, exc)


class AgentManager:
    def __init__(self, config_path: Path, project_root: Path) -> None:
        self.config_path = config_path
        self.project_root = project_root
        self._agents_lock = threading.Lock()
        self.agents: list[dict] = []
        self.reload_config()

    def reload_config(self) -> None:
        invalidate_services_cache()
        if self.config_path.exists():
            with self._agents_lock:
                self.agents = dashboard_agents(str(self.config_path))

    @staticmethod
    def _resolve_existing_path(candidates: list[str | Path | None]) -> Path | None:
        for c in candidates:
            if not c:
                continue
            p = Path(str(c)).expanduser()
            if p.exists():
                return p
        return None

    @staticmethod
    def _label_running_map() -> dict[str, bool]:
        running: dict[str, bool] = {}
        for s in get_managed_services():
            name = s.get("name", "")
            pid = s.get("pid")
            running[name] = pid is not None and pid != "-"
        return running

    @staticmethod
    def _clear_agent_runtime_dir(agent_id: str, project_root: Path) -> dict[str, Any]:
        agent_slug = str(agent_id or "").strip()
        if not agent_slug:
            raise ValueError("agent_id is required")
        runtime_dir = (project_root / "data" / "agents" / agent_slug).resolve()
        runtime_root = (project_root / "data" / "agents").resolve()
        if runtime_dir.parent != runtime_root:
            raise ValueError("Refusing to clear unexpected runtime path")
        runtime_dir.mkdir(parents=True, exist_ok=True)
        removed = 0
        for child in runtime_dir.iterdir():
            if child.is_dir():
                shutil.rmtree(child)
            else:
                child.unlink()
            removed += 1
        return {"ok": True, "removed": removed, "path": str(runtime_dir)}

    def get_all_states(self) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        running_labels = self._label_running_map()
        with self._agents_lock:
            agent_snapshot = list(self.agents)
        for a in agent_snapshot:
            agent_id = a.get("id", "unknown")
            lock_path = self._resolve_existing_path([
                a.get("lock"),
                self.project_root / f"data/agents/{agent_id}/.run.lock",
            ])
            db_path = self._resolve_existing_path([
                a.get("db"),
                self.project_root / f"data/agents/{agent_id}/state.db",
            ])
            log_path = self._resolve_existing_path([
                a.get("log"),
                self.project_root / f"data/agents/{agent_id}/{agent_id}.log",
            ])
            service_active = bool(running_labels.get(a.get("label", ""), False))
            is_active = (lock_path is not None and lock_path.exists()) or service_active
            state = OfficeEngine.parse_db_state(str(db_path) if db_path else None, agent_id, is_active, a.get("rooms", {}))
            content = ""
            if log_path and log_path.exists():
                try:
                    with open(log_path, "rb") as f:
                        f.seek(0, os.SEEK_END)
                        size = f.tell()
                        f.seek(max(0, size - 20000), os.SEEK_SET)
                        content = f.read().decode("utf-8", errors="replace")
                except Exception as exc:
                    logging.warning("AgentManager: failed to read log %s: %s", log_path, exc)
                    content = ""
            if (state.get("status") or "").lower() == "standby":
                state = OfficeEngine.parse_log(content, is_active, a.get("rooms", {}))
            elif content:
                tail_lines = [line.strip() for line in content.splitlines()[-20:] if line.strip()]
                if tail_lines:
                    state["logs"] = (tail_lines + (state.get("logs") or []))[:40]
            state.update({"id": a.get("id"), "role": a.get("role"), "emoji": a.get("emoji"), "color": a.get("color", "#81ecff"), "active": is_active, "runtime": a.get("runtime", {})})
            results.append(state)
        return results

    def get_agent_db_path(self, agent_id: str) -> Path | None:
        with self._agents_lock:
            agent_snapshot = list(self.agents)
        for a in agent_snapshot:
            if a.get("id") == agent_id:
                return self._resolve_existing_path([
                    a.get("db"),
                    self.project_root / f"data/agents/{agent_id}/state.db",
                ])
        return None

    def get_runtime_inspector(self) -> dict[str, Any]:
        out: list[dict[str, Any]] = []
        with self._agents_lock:
            agent_snapshot = list(self.agents)
        for a in agent_snapshot:
            row = {
                "id": a.get("id"),
                "db_path": a.get("db"),
                "lock_path": a.get("lock"),
                "db": {"exists": False, "tables": {}, "last_events": []},
                "lock": {"exists": False, "content": ""},
            }
            db_path = Path(str(a.get("db", ""))).expanduser() if a.get("db") else None
            lock_path = Path(str(a.get("lock", ""))).expanduser() if a.get("lock") else None

            if db_path and db_path.exists():
                try:
                    with sqlite3.connect(str(db_path)) as conn:
                        conn.row_factory = sqlite3.Row
                        row["db"]["exists"] = True
                        for t in ("runs", "handoffs", "cooldowns", "agent_events", "kv_store"):
                            try:
                                c = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                            except Exception as exc:
                                logging.warning("AgentManager: table count failed for %s: %s", a.get("id", "?"), exc)
                                c = None
                            row["db"]["tables"][t] = c
                        try:
                            ev = conn.execute(
                                """
                                SELECT event_type, task_identifier, task_title, created_at
                                FROM agent_events ORDER BY id DESC LIMIT 8
                                """
                            ).fetchall()
                            row["db"]["last_events"] = [dict(x) for x in ev]
                        except Exception as exc:
                            logging.warning("AgentManager: last events query failed for %s: %s", a.get("id", "?"), exc)
                            row["db"]["last_events"] = []
                except Exception as exc:
                    row["db"]["exists"] = False
                    row["db"]["error"] = str(exc)

            if lock_path and lock_path.exists():
                row["lock"]["exists"] = True
                try:
                    row["lock"]["content"] = lock_path.read_text(encoding="utf-8", errors="replace")[:2000]
                except Exception as exc:
                    row["lock"]["content"] = f"<read error: {exc}>"

            out.append(row)
        return {"items": out}

    def perform_action(self, agent_id: str, action: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        with self._agents_lock:
            agent = next((a for a in self.agents if a.get("id") == agent_id), None)
        if not agent:
            logging.warning("AgentManager: agent %s not found", agent_id)
            return {"error": "NotFound"}
        invalidate_services_cache()
        payload = payload or {}

        plist = agent.get("plist")
        lock = agent.get("lock")
        role = agent.get("role", agent_id)

        logging.info("AgentManager: action %s on %s (plist: %s)", action, agent_id, plist)

        try:
            if action == "stop":
                if plist:
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    bootout(cfg.launchd_label)
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                send_telegram_message(f"⏹ *{role}* stopped.")
                return {"ok": True}

            elif action == "start":
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                if plist:
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    write_plist(cfg.plist_path, render_plist(cfg))
                    bootstrap(cfg.plist_path, cfg.launchd_label)
                else:
                    proc = subprocess.Popen(agent.get("command", []), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    try:
                        proc.communicate(timeout=30)
                    except subprocess.TimeoutExpired:
                        logging.warning("AgentManager: start command timed out for %s", agent_id)
                        _terminate_process_group(proc)
                send_telegram_message(f"▶️ *{role}* started.")
                return {"ok": True}

            elif action == "restart":
                if plist:
                    logging.info("AgentManager: restarting via plist: %s", plist)
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    bootout(cfg.launchd_label)
                    if lock and Path(lock).exists(): Path(lock).unlink()
                    write_plist(cfg.plist_path, render_plist(cfg))
                    bootstrap(cfg.plist_path, cfg.launchd_label)
                else:
                    logging.info("AgentManager: restarting via process: %s", agent.get('command', []))
                    if lock and Path(lock).exists(): Path(lock).unlink()
                    proc = subprocess.Popen(agent.get("command", []), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    try:
                        proc.communicate(timeout=30)
                    except subprocess.TimeoutExpired:
                        logging.warning("AgentManager: restart command timed out for %s", agent_id)
                        _terminate_process_group(proc)

                send_telegram_message(f"🔄 *{role}* restarted.")
                return {"ok": True}
            elif action == "install":
                cfg = load_agent_config(agent_id, str(self.config_path))
                write_plist(cfg.plist_path, render_plist(cfg))
                bootstrap(cfg.plist_path, cfg.launchd_label)
                send_telegram_message(f"▶️ *{role}* service installed.")
                return {"ok": True}
            elif action == "uninstall":
                cfg = load_agent_config(agent_id, str(self.config_path))
                bootout(cfg.launchd_label)
                plist_path = Path(cfg.plist_path)
                if plist_path.exists():
                    plist_path.unlink()
                if platform.system() == "Linux":
                    timer_path = Path(str(plist_path).replace(".service", ".timer"))
                    if timer_path.exists():
                        timer_path.unlink()
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                send_telegram_message(f"⏹ *{role}* service removed.")
                return {"ok": True}
            elif action == "run_once":
                cfg = load_agent_config(agent_id, str(self.config_path))
                runner_path = Path(cfg.runner_path)
                if not runner_path.exists():
                    raw_runner = cfg.runtime.get("runner_path", "runner.py")
                    runner_path = self.project_root / raw_runner
                proc = subprocess.Popen(
                    [cfg.python_bin, str(runner_path), "--agent", cfg.id, "--once"],
                    cwd=str(self.project_root),
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                try:
                    proc.communicate(timeout=300)
                except subprocess.TimeoutExpired:
                    logging.warning("AgentManager: run_once timed out for %s", agent_id)
                    _terminate_process_group(proc)
                send_telegram_message(f"▶️ *{role}* single cycle started.")
                return {"ok": True}
            elif action == "clear_cooldown":
                cfg = load_agent_config(agent_id, str(self.config_path))
                task_id = str(payload.get("task_id") or "").strip()
                with sqlite3.connect(cfg.db_path) as conn:
                    if task_id:
                        conn.execute("DELETE FROM cooldowns WHERE task_id = ?", (task_id,))
                    else:
                        conn.execute("DELETE FROM cooldowns")
                    conn.commit()
                return {"ok": True, "task_id": task_id or None}
            elif action == "clear_agent_runtime":
                if plist:
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    try:
                        bootout(cfg.launchd_label)
                    except Exception:
                        logging.warning("AgentManager: bootout failed for %s", agent_id, exc_info=True)
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                cleared = self._clear_agent_runtime_dir(agent_id, self.project_root)
                send_telegram_message(f"🧹 *{role}* runtime files cleaned.")
                return cleared
        except Exception as e:
            logging.error("AgentManager: error performing %s: %s", action, e)
            return {"error": str(e)}

        return {"error": "Invalid"}

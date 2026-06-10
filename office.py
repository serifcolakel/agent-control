import http.server
import logging
import json
import argparse
import os
import re
import subprocess
import time
import threading
import sys
import sqlite3
from datetime import datetime, timezone
from contextlib import suppress
from socketserver import ThreadingMixIn
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import http.client
import urllib.request
from engine.notifications import send_telegram_message
from engine.office_registry import dashboard_agents
from engine.plist import render_plist
from engine.launchd import bootstrap, bootout, write_plist
from engine.config import load_agent_config
from engine.control_plane import ControlPlane
from engine.legacy_import import import_legacy_folders

# --- CONFIGURATION ---
LINEAR_API_KEY = os.getenv("LINEAR_API_KEY", "")
PROJECT_ROOT = Path(__file__).resolve().parent
REGISTRY_PATH = Path(os.getenv("AGENT_CTRL_REGISTRY_PATH", str(PROJECT_ROOT / "registry.json")))
SERVICE_FILTER = os.getenv("AGENT_CTRL_SERVICE_FILTER", "agentctrl")
control_plane = ControlPlane(REGISTRY_PATH, PROJECT_ROOT)

class OfficeEngine:
    @staticmethod
    def parse_db_state(db_path, agent_id, is_active, rooms):
        state = {"status": "Standby", "room": "Home", "task": "Awaiting next directive", "task_id": None, "history": [], "logs": []}
        if not db_path or not Path(db_path).exists():
            return state
        try:
            with sqlite3.connect(str(db_path)) as conn:
                conn.row_factory = sqlite3.Row
                ev = conn.execute(
                    """
                    SELECT event_type, task_identifier, task_title, created_at
                    FROM agent_events
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 1
                    """,
                    (agent_id,),
                ).fetchone()
                recent = conn.execute(
                    """
                    SELECT task_identifier, status, summary, finished_at
                    FROM runs
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 10
                    """,
                    (agent_id,),
                ).fetchall()
                events = conn.execute(
                    """
                    SELECT event_type, task_identifier, task_title, created_at
                    FROM agent_events
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 20
                    """,
                    (agent_id,),
                ).fetchall()
        except Exception:
            return state

        if recent:
            state["history"] = [
                r["task_identifier"]
                for r in recent
                if (r["status"] or "").strip().lower() in {"completed", "success"}
            ][:10]
            state["logs"] = [f'{r["task_identifier"]} {r["status"]}: {r["summary"]}' for r in recent][:20]
        if events:
            ev_logs = []
            for e in events:
                et = e["event_type"] or "event"
                tid = e["task_identifier"] or "-"
                title = e["task_title"] or ""
                ev_logs.append(f"[{et}] {tid} {title}".strip())
            state["logs"] = (ev_logs + state["logs"])[:40]

        if not ev:
            if not is_active:
                state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
            return state

        et = (ev["event_type"] or "").strip()
        tid = (ev["task_identifier"] or "").strip()
        ttitle = (ev["task_title"] or "").strip()
        task_text = ttitle or (f"Task {tid}" if tid else "Awaiting next directive")
        created_at = ev["created_at"] or ""
        last_age_sec = None
        try:
            last_age_sec = (datetime.now(timezone.utc) - datetime.fromisoformat(created_at)).total_seconds()
        except Exception:
            pass

        if et in {"task_start"}:
            state.update({"status": "Working", "room": rooms.get("working", "Office"), "task_id": tid or None, "task": task_text})
        elif et in {"task_done"}:
            state.update({"status": "Idle", "room": rooms.get("idle", "Lobby"), "task_id": None, "task": "Awaiting next directive"})
        elif et in {"task_blocked"}:
            state.update({"status": "Blocked", "room": rooms.get("waiting", "Queue"), "task_id": tid or None, "task": task_text})
        elif et in {"task_failed"}:
            state.update({"status": "Error", "room": rooms.get("waiting", "Queue"), "task_id": tid or None, "task": task_text})
        elif et in {"idle", "cycle_start"}:
            state.update({"status": "Idle", "room": rooms.get("idle", "Lobby"), "task_id": None, "task": "Awaiting next directive"})
        else:
            state.update({"status": "Standby", "room": "Home", "task_id": tid or None, "task": task_text})

        # If we have fresh lifecycle events, keep node visually active even if lock file is stale.
        if last_age_sec is not None and last_age_sec < 180 and state["status"] in {"Standby", "Idle"}:
            state["status"] = "Ready"
            state["room"] = rooms.get("idle", "Lobby")

        if not is_active and state["status"] not in {"Working", "Executing", "Ready"}:
            state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
        return state

    @staticmethod
    def parse_log(content, is_active, rooms):
        state = {"status": "Standby", "room": "Home", "task": "Awaiting next directive", "task_id": None, "history": [], "logs": []}
        if not is_active:
            state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
            return state
        if not content:
            return state
        lines = content.splitlines()
        state["logs"] = [l.strip() for l in lines[-40:] if l.strip()]
        completed = re.findall(r"Task ([\w.-]+) completed with status=(?:completed|success)", content)
        completed += re.findall(r"Task ([\w.-]+)\s+→\s+status=(?:completed|success)", content)
        state["history"] = list(dict.fromkeys(completed).keys())[-10:]

        # Detect latest in-progress marker from standardized runner/orchestrator logs.
        processing_match = None
        processing_idx = -1
        for pat in (
            r"\[[^\]]+\]\s+Processing\s+([\w.-]+)\s+\((.*?)\)",
            r"Processing task\s+([\w.-]+)\s+\((.*?)\)",
            r"Processing\s+([\w.-]+)\s+\((.*?)\)",
        ):
            m = list(re.finditer(pat, content))
            if m:
                processing_match = m[-1]
                processing_idx = m[-1].start()
                break

        cli_match = None
        cli_idx = -1
        m_cli = list(re.finditer(r"CLI provider command started for\s+([\w.-]+):", content))
        if m_cli:
            cli_match = m_cli[-1]
            cli_idx = m_cli[-1].start()

        done_idx = max(
            content.rfind("completed with status"),
            content.rfind("→ status="),
        )

        if processing_match and processing_idx > done_idx:
            tid = processing_match.group(1)
            tdesc = (processing_match.group(2) or tid).strip()
            state.update({
                "status": "Working",
                "room": rooms.get("working", "Office"),
                "task_id": tid,
                "task": tdesc,
            })
            # Escalate to executing if provider command is newer.
            if cli_match and cli_idx > processing_idx:
                state["status"] = "Executing"
                state["room"] = "Codex / Node"
            return state

        if cli_match and cli_idx > done_idx:
            tid = cli_match.group(1)
            state.update({
                "status": "Executing",
                "room": "Codex / Node",
                "task_id": tid,
                "task": f"Task {tid}",
            })
            return state

        return state

def get_managed_services():
    """Parse launchctl list to find matching managed services."""
    try:
        # We use check_output with shell=True to easily pipe to grep
        result = subprocess.check_output(
            f"launchctl list | grep {SERVICE_FILTER}",
            shell=True,
            text=True
        )
        lines = result.strip().split("\n")
        parsed = []
        for line in lines:
            parts = line.split()
            if len(parts) >= 3:
                # parts[0] is PID (or '-' if stopped), parts[1] is exit code, parts[2] is name
                parsed.append({
                    "pid": parts[0],
                    "status": parts[1],
                    "name": parts[2]
                })
        return parsed
    except Exception:
        return []

def get_system_info():
    """Gather Agent Control related process info for the system monitor panel."""
    info = {"processes": [], "cli_active": False, "cpu_pct": 0, "ram_pct": 0, "native_services": []}
    try:
        # Native launchctl services
        info["native_services"] = get_managed_services()
        active_labels = {s.get("name", "") for s in info["native_services"] if s.get("pid") != "-"}

        # Process info from ps aux
        result = subprocess.run(
            ["ps", "aux"],
            capture_output=True, text=True, timeout=3
        )
        project_hint = str(PROJECT_ROOT)
        related_markers = ["agent-ctrl", "office.py", "runner.py", "com.agentctrl."]
        for line in result.stdout.splitlines():
            low = line.lower()
            parts = line.split()
            if len(parts) < 11:
                continue
            cmd_full = " ".join(parts[10:])
            cmd_low = cmd_full.lower()
            is_related = any(m in cmd_low for m in related_markers) or (project_hint.lower() in cmd_low)
            # Allow CLI tools only when launched under related context.
            if any(k in cmd_low for k in ["codex", "opencode", "claude", "gemini"]) and not is_related:
                continue
            if not is_related:
                continue
            if "grep" in cmd_low or "ps aux" in cmd_low:
                continue
            cpu = float(parts[2]) if parts[2].replace('.', '').isdigit() else 0
            mem = float(parts[3]) if parts[3].replace('.', '').isdigit() else 0
            info["processes"].append({"cmd": cmd_full[:90], "cpu": cpu, "mem": mem, "pid": parts[1]})
            if any(k in cmd_low for k in ["codex", "opencode", "claude", "gemini"]):
                info["cli_active"] = True

        info["processes"] = sorted(info["processes"], key=lambda x: x["cpu"], reverse=True)[:10]
        info["cpu_pct"] = min(99, sum(p["cpu"] for p in info["processes"]))
        info["ram_pct"] = min(99, sum(p["mem"] for p in info["processes"]))
    except Exception as e:
        info["error"] = str(e)
    return info

class AgentManager:
    def __init__(self, config_path):
        self.config_path = config_path
        self.agents = []
        self.reload_config()
    def reload_config(self):
        if self.config_path.exists():
            self.agents = dashboard_agents(str(self.config_path))

    @staticmethod
    def _resolve_existing_path(candidates):
        for c in candidates:
            if not c:
                continue
            p = Path(str(c)).expanduser()
            if p.exists():
                return p
        return None

    @staticmethod
    def _label_running_map():
        running = {}
        for s in get_managed_services():
            name = s.get("name", "")
            running[name] = (s.get("pid") != "-")
        return running

    @staticmethod
    def _clear_agent_runtime_dir(agent_id):
        agent_slug = str(agent_id or "").strip()
        if not agent_slug:
            raise ValueError("agent_id is required")
        runtime_dir = (PROJECT_ROOT / "data" / "agents" / agent_slug).resolve()
        runtime_root = (PROJECT_ROOT / "data" / "agents").resolve()
        if runtime_dir.parent != runtime_root:
            raise ValueError("Refusing to clear unexpected runtime path")
        runtime_dir.mkdir(parents=True, exist_ok=True)
        removed = 0
        for child in runtime_dir.iterdir():
            if child.is_dir():
                import shutil
                shutil.rmtree(child)
            else:
                child.unlink()
            removed += 1
        return {"ok": True, "removed": removed, "path": str(runtime_dir)}

    def get_all_states(self):
        results = []
        running_labels = self._label_running_map()
        for a in self.agents:
            lock_path = self._resolve_existing_path([
                a.get("lock"),
                PROJECT_ROOT / f"data/agents/{a['id']}/.run.lock",
            ])
            db_path = self._resolve_existing_path([
                a.get("db"),
                PROJECT_ROOT / f"data/agents/{a['id']}/state.db",
            ])
            log_path = self._resolve_existing_path([
                a.get("log"),
                PROJECT_ROOT / f"data/agents/{a['id']}/{a['id']}.log",
            ])
            service_active = bool(running_labels.get(a.get("label", ""), False))
            is_active = (lock_path is not None and lock_path.exists()) or service_active
            # Primary source: structured state DB. Fallback: log parsing.
            state = OfficeEngine.parse_db_state(str(db_path) if db_path else None, a["id"], is_active, a["rooms"])
            content = ""
            if log_path and log_path.exists():
                try:
                    # Tail-like read to keep UI light while preserving latest runtime lines.
                    with open(log_path, "rb") as f:
                        f.seek(0, os.SEEK_END)
                        size = f.tell()
                        f.seek(max(0, size - 20000), os.SEEK_SET)
                        content = f.read().decode("utf-8", errors="replace")
                except Exception:
                    content = ""
            if state.get("status") in {"Standby"}:
                state = OfficeEngine.parse_log(content, is_active, a["rooms"])
            elif content:
                tail_lines = [l.strip() for l in content.splitlines()[-20:] if l.strip()]
                if tail_lines:
                    state["logs"] = (tail_lines + (state.get("logs") or []))[:40]
            state.update({"id": a["id"], "role": a["role"], "emoji": a["emoji"], "color": a["color"], "active": is_active})
            results.append(state)
        return results

    def get_runtime_inspector(self):
        out = []
        for a in self.agents:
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
                row["db"]["exists"] = True
                try:
                    with sqlite3.connect(str(db_path)) as conn:
                        conn.row_factory = sqlite3.Row
                        for t in ("runs", "handoffs", "cooldowns", "agent_events", "kv_store"):
                            try:
                                c = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                            except Exception:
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
                        except Exception:
                            row["db"]["last_events"] = []
                except Exception as exc:
                    row["db"]["error"] = str(exc)

            if lock_path and lock_path.exists():
                row["lock"]["exists"] = True
                try:
                    row["lock"]["content"] = lock_path.read_text(encoding="utf-8", errors="replace")[:2000]
                except Exception as exc:
                    row["lock"]["content"] = f"<read error: {exc}>"

            out.append(row)
        return {"items": out}
    def perform_action(self, agent_id, action, payload=None):
        agent = next((a for a in self.agents if a["id"] == agent_id), None)
        if not agent: 
            print(f"FAILED: Agent {agent_id} not found.")
            return {"error": "NotFound"}
        payload = payload or {}
        
        plist = agent.get("plist")
        lock = agent.get("lock")
        role = agent.get("role", agent_id)

        print(f"ACTION: {action} on {agent_id} (plist: {plist})")

        try:
            if action == "stop":
                if plist:
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    bootout(cfg.launchd_label)
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                send_telegram_message(f"⏹ *{role}* durduruldu.")
                return {"ok": True}
                
            elif action == "start":
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                if plist:
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    write_plist(cfg.plist_path, render_plist(cfg))
                    bootstrap(cfg.plist_path, cfg.launchd_label)
                else:
                    subprocess.Popen(agent["command"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                send_telegram_message(f"▶️ *{role}* başlatıldı.")
                return {"ok": True}
                
            elif action == "restart":
                if plist:
                    print(f"RESTARTING via plist: {plist}")
                    cfg = load_agent_config(agent_id, str(self.config_path))
                    bootout(cfg.launchd_label)
                    if lock and Path(lock).exists(): Path(lock).unlink()
                    write_plist(cfg.plist_path, render_plist(cfg))
                    bootstrap(cfg.plist_path, cfg.launchd_label)
                else:
                    print(f"RESTARTING via process: {agent['command']}")
                    if lock and Path(lock).exists(): Path(lock).unlink()
                    subprocess.Popen(agent["command"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                
                send_telegram_message(f"🔄 *{role}* yeniden başlatıldı.")
                return {"ok": True}
            elif action == "install":
                cfg = load_agent_config(agent_id, str(self.config_path))
                write_plist(cfg.plist_path, render_plist(cfg))
                bootstrap(cfg.plist_path, cfg.launchd_label)
                send_telegram_message(f"▶️ *{role}* servisi kuruldu.")
                return {"ok": True}
            elif action == "uninstall":
                cfg = load_agent_config(agent_id, str(self.config_path))
                bootout(cfg.launchd_label)
                plist_path = Path(cfg.plist_path)
                if plist_path.exists():
                    plist_path.unlink()
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                send_telegram_message(f"⏹ *{role}* servisi kaldırıldı.")
                return {"ok": True}
            elif action == "run_once":
                cfg = load_agent_config(agent_id, str(self.config_path))
                runner_path = Path(cfg.runner_path)
                if not runner_path.exists():
                    raw_runner = cfg.runtime.get("runner_path", "runner.py")
                    runner_path = PROJECT_ROOT / raw_runner
                subprocess.Popen(
                    [cfg.python_bin, str(runner_path), "--agent", cfg.id, "--once"],
                    cwd=str(PROJECT_ROOT),
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                send_telegram_message(f"▶️ *{role}* tek döngü başlatıldı.")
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
                    with suppress(Exception):
                        bootout(cfg.launchd_label)
                if lock and Path(lock).exists():
                    Path(lock).unlink()
                cleared = self._clear_agent_runtime_dir(agent_id)
                send_telegram_message(f"🧹 *{role}* runtime dosyaları temizlendi.")
                return cleared
        except Exception as e:
            print(f"ERROR performing {action}: {e}")
            return {"error": str(e)}
            
        return {"error": "Invalid"}

class OfficeHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): return
    def _write_cors_headers(self):
        origin = self.headers.get("Origin", "")
        if origin.startswith("http://localhost:") or origin.startswith("http://127.0.0.1:"):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        else:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
    def do_OPTIONS(self):
        self.send_response(204)
        self._write_cors_headers()
        self.end_headers()
    def _read_json(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/":
            self.send_response(200); self.send_header("Content-type", "text/html"); self.end_headers()
            self.wfile.write(TEMPLATE.encode())
        elif path == "/api/stream": self.handle_stream()
        elif path == "/api/version":
            try:
                office_mtime = int((PROJECT_ROOT / "office.py").stat().st_mtime)
            except Exception:
                office_mtime = 0
            self._send_json({"version": office_mtime})
        elif path == "/api/sysinfo": self._send_json(get_system_info())
        elif path.startswith("/assets/"):
            asset = (PROJECT_ROOT / path.lstrip("/")).resolve()
            assets_root = (PROJECT_ROOT / "assets").resolve()
            if not str(asset).startswith(str(assets_root)) or not asset.exists() or not asset.is_file():
                self.send_error(404)
                return
            ctype = "application/octet-stream"
            if asset.suffix.lower() == ".ico":
                ctype = "image/x-icon"
            elif asset.suffix.lower() == ".png":
                ctype = "image/png"
            elif asset.suffix.lower() == ".svg":
                ctype = "image/svg+xml"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            with suppress(BrokenPipeError, ConnectionResetError):
                self.wfile.write(asset.read_bytes())
            return
        elif path.startswith("/api/issue/"): self._send_json(self._fetch_linear(path.split("/")[-1]))
        elif path == "/api/agents":
            self._send_json({"items": control_plane.list_agents()})
        elif path.startswith("/api/agents/") and path.endswith("/prompt"):
            try:
                aid = path.split("/")[-2]
                self._send_json(control_plane.get_prompt(aid))
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path.startswith("/api/agents/") and path.endswith("/docs"):
            try:
                aid = path.split("/")[-2]
                self._send_json(control_plane.get_agent_docs(aid))
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path.startswith("/api/agents/") and path.endswith("/tasks"):
            try:
                aid = path.split("/")[-2]
                source = parse_qs(parsed.query).get("source", [None])[0]
                self._send_json(control_plane.list_tasks(aid, source))
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path == "/api/fs/dirs":
            try:
                req_path = parse_qs(parsed.query).get("path", [None])[0]
                self._send_json(control_plane.list_directories(req_path))
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path == "/api/settings":
            self._send_json(control_plane.get_settings())
        elif path == "/api/secrets":
            reveal = parse_qs(parsed.query).get("reveal", ["false"])[0].lower() == "true"
            self._send_json(control_plane.get_secrets(reveal=reveal))
        elif path == "/api/prompts":
            try:
                items = []
                for base in (PROJECT_ROOT / "engine" / "prompts", PROJECT_ROOT / "reference"):
                    if not base.exists():
                        continue
                    for p in sorted(base.glob("*.md")):
                        try:
                            content = p.read_text(encoding="utf-8")
                        except Exception:
                            content = ""
                        items.append({
                            "name": p.name,
                            "path": str(p),
                            "content": content,
                        })
                self._send_json({"items": items})
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path == "/api/runtime-inspector":
            try:
                self._send_json(manager.get_runtime_inspector())
            except Exception as e:
                self._send_json({"error": str(e)})
        elif path == "/api/resolve-cli-path":
            try:
                tool = parse_qs(parsed.query).get("tool", ["codex"])[0]
                from engine.control_plane import _resolve_cli_binary, _default_cli_command
                binary = _resolve_cli_binary(tool)
                command = _default_cli_command(tool, "")
                self._send_json({"tool": tool, "binary": binary, "command": command})
            except Exception as e:
                self._send_json({"error": str(e)})
        else: self.send_error(404)
    def do_POST(self):
        if self.path.startswith("/api/agent/") and self.path.endswith("/action"):
            aid = self.path.split("/")[-2]
            body = self._read_json()
            self._send_json(manager.perform_action(aid, body.get("action"), body))
            return
        if self.path.startswith("/api/agents/") and self.path.endswith("/duplicate"):
            try:
                aid = self.path.split("/")[-2]
                body = self._read_json() if self.headers.get("Content-Length") else {}
                new_id = body.get("new_id")
                self._send_json(control_plane.duplicate_agent(aid, new_id=new_id))
                manager.reload_config()
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/agents":
            try:
                body = self._read_json()
                agent = control_plane.upsert_agent(body)
                manager.reload_config()
                self._send_json({"ok": True, "agent": agent})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path.startswith("/api/agents/") and self.path.endswith("/prompt"):
            try:
                aid = self.path.split("/")[-2]
                body = self._read_json()
                updated = control_plane.set_prompt(aid, body.get("prompt", ""))
                self._send_json({"ok": True, **updated})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path.startswith("/api/agents/") and self.path.endswith("/docs"):
            try:
                aid = self.path.split("/")[-2]
                body = self._read_json()
                self._send_json(control_plane.set_agent_docs(aid, body.get("docs", "")))
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/import/legacy":
            try:
                body = self._read_json()
                include = body.get("include")
                if include is not None and not isinstance(include, list):
                    raise ValueError("include must be a list of folder names")
                result = import_legacy_folders(control_plane, PROJECT_ROOT, include=include)
                manager.reload_config()
                self._send_json(result)
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/settings":
            try:
                body = self._read_json()
                self._send_json({"ok": True, **control_plane.set_settings(body.get("items", body))})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/secrets":
            try:
                body = self._read_json()
                self._send_json({"ok": True, **control_plane.set_secrets(body.get("items", body))})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/test/notification":
            try:
                body = self._read_json()
                settings = control_plane.get_settings().get("items", {})
                secrets = control_plane.get_secrets(reveal=True).get("items", {})
                old_token = os.environ.get("TELEGRAM_BOT_TOKEN")
                old_chat = os.environ.get("TELEGRAM_CHAT_ID")
                token = body.get("TELEGRAM_BOT_TOKEN") or secrets.get("TELEGRAM_BOT_TOKEN") or settings.get("TELEGRAM_BOT_TOKEN")
                chat = body.get("TELEGRAM_CHAT_ID") or secrets.get("TELEGRAM_CHAT_ID") or settings.get("TELEGRAM_CHAT_ID")
                if token:
                    os.environ["TELEGRAM_BOT_TOKEN"] = token
                if chat:
                    os.environ["TELEGRAM_CHAT_ID"] = chat
                send_telegram_message(body.get("message") or "Agent Control notification test")
                if old_token is None:
                    os.environ.pop("TELEGRAM_BOT_TOKEN", None)
                else:
                    os.environ["TELEGRAM_BOT_TOKEN"] = old_token
                if old_chat is None:
                    os.environ.pop("TELEGRAM_CHAT_ID", None)
                else:
                    os.environ["TELEGRAM_CHAT_ID"] = old_chat
                self._send_json({"ok": True})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        if self.path == "/api/prompt/improve":
            try:
                body = self._read_json()
                prompt_text = str(body.get("prompt") or "").strip()
                if not prompt_text:
                    raise ValueError("prompt is required")
                model = str(body.get("model") or "openrouter/auto").strip()
                settings = control_plane.get_settings().get("items", {})
                secrets = control_plane.get_secrets(reveal=True).get("items", {})
                api_key = (
                    body.get("openrouter_api_key")
                    or secrets.get("OPENROUTER_API_KEY")
                    or settings.get("OPENROUTER_API_KEY")
                    or os.getenv("OPENROUTER_API_KEY")
                )
                if not api_key:
                    raise ValueError("OPENROUTER_API_KEY not set")
                site_url = body.get("site_url") or settings.get("OPENROUTER_SITE_URL") or "http://localhost:8080"
                site_name = body.get("site_name") or settings.get("OPENROUTER_SITE_NAME") or "Agent Control"
                instruction = str(body.get("improve_instruction") or "").strip() or (
                    "Improve the following system/developer prompt for autonomous coding agents. "
                    "Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. "
                    "Return only improved prompt text."
                )
                payload = json.dumps(
                    {
                        "model": model,
                        "messages": [
                            {"role": "system", "content": instruction},
                            {"role": "user", "content": prompt_text},
                        ],
                    }
                ).encode("utf-8")
                req = urllib.request.Request(
                    "https://openrouter.ai/api/v1/chat/completions",
                    data=payload,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "HTTP-Referer": str(site_url),
                        "X-OpenRouter-Title": str(site_name),
                        "Content-Type": "application/json",
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=45) as resp:
                    raw = resp.read().decode("utf-8")
                data = json.loads(raw)
                content = (
                    (((data.get("choices") or [{}])[0]).get("message") or {}).get("content")
                    or ""
                ).strip()
                self._send_json({"ok": True, "improved_prompt": content, "model": model})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        self.send_error(404)
    def do_PUT(self):
        if self.path.startswith("/api/agents/"):
            try:
                aid = self.path.split("/")[-1]
                body = self._read_json()
                new_id = body.get("id")
                if new_id and new_id != aid:
                    control_plane.rename_agent(aid, new_id)
                    agent = control_plane.upsert_agent(body)
                else:
                    body["id"] = aid
                    agent = control_plane.upsert_agent(body)
                manager.reload_config()
                self._send_json({"ok": True, "agent": agent})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        self.send_error(404)
    def do_DELETE(self):
        if self.path.startswith("/api/agents/"):
            try:
                aid = self.path.split("/")[-1]
                removed = control_plane.delete_agent(aid)
                manager.reload_config()
                self._send_json({"ok": True, "agent": removed})
            except Exception as e:
                self._send_json({"error": str(e)})
            return
        self.send_error(404)
    def handle_stream(self):
        self.send_response(200)
        self._write_cors_headers()
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        try:
            while True:
                self.wfile.write(f"data: {json.dumps(manager.get_all_states())}\n\n".encode())
                self.wfile.flush()
                time.sleep(2)
        except (ConnectionResetError, BrokenPipeError):
            logging.debug("Stream connection closed by peer.")
        except Exception as e:
            logging.debug(f"Stream exception: {e}")
    def _send_json(self, data):
        try:
            self.send_response(200)
            self._write_cors_headers()
            self.send_header("Content-type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())
        except (BrokenPipeError, ConnectionResetError):
            return
    def _fetch_linear(self, id):
        if not LINEAR_API_KEY: return {"error": "NoKey"}
        num_match = re.search(r"\d+", id)
        num = num_match.group() if num_match else "0"
        q = {"query": f'{{ issues(filter: {{ number: {{ eq: {num} }} }}) {{ nodes {{ title description state {{ name }} priority }} }} }}'}
        try:
            conn = http.client.HTTPSConnection("api.linear.app")
            conn.request("POST", "/graphql", json.dumps(q), {"Authorization": LINEAR_API_KEY, "Content-Type": "application/json"})
            res = conn.getresponse(); data = json.loads(res.read().decode())
            nodes = data.get("data", {}).get("issues", {}).get("nodes", [])
            return nodes[0] if nodes else {"error": "NotFound"}
        except Exception as e: return {"error": str(e)}

class ThreadedHTTPServer(ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        import sys
        exctype, value = sys.exc_info()[:2]
        # Suppress common connection reset errors that occur when clients disconnect abruptly
        if exctype is ConnectionResetError or (isinstance(value, OSError) and getattr(value, 'errno', None) == 54):
            return
        super().handle_error(request, client_address)
manager = AgentManager(REGISTRY_PATH)

TEMPLATE = r"""<!DOCTYPE html>
<html lang="en" class="h-full">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Agent Control · Office Visualizer v0.1</title>
  <link rel="icon" href="/assets/logo.ico" type="image/x-icon"/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet"/>
  <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
  <script src="https://www.youtube.com/iframe_api"></script>
  <style>
    /* ═══════════════════════════════════════════
       DESIGN SYSTEM: THE NEON TERMINAL v0.1
       Creative North Star: The Cyber-Bureaucrat
       ═══════════════════════════════════════════ */
    :root {
      --surface:         #080F18;
      --surface-low:     #0C141E;
      --surface-high:    #17202C;
      --surface-highest: #1D2634;
      --surface-bright:  #222D3B;
      --primary:         #81ECFF;
      --primary-dim:     #00D4EC;
      --primary-glow:    rgba(129,236,255,0.25);
      --secondary:       #FFD709;
      --secondary-glow:  rgba(255,215,9,0.25);
      --error:           #FF716C;
      --emerald:         #10B981;
      --on-surface:      #E8EEFC;
      --on-surface-dim:  #A5ABB8;
      --on-surface-muted:#6F7682;
      --on-primary:      #003840;
      --font-ui:   'Inter', sans-serif;
      --font-head: 'Space Grotesk', sans-serif;
      --font-mono: 'JetBrains Mono', monospace;
      --left-panel-w: 360px;
      --right-panel-w: 360px;
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; overflow: hidden; }
    body { background: var(--surface); color: var(--on-surface); font-family: var(--font-ui); display: flex; flex-direction: column; font-size: 14px; line-height: 1.5; }
    ::-webkit-scrollbar { width: 4px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: var(--surface-highest); }

    @keyframes pulse-cyan { 0%,100%{opacity:0.4;box-shadow:0 0 5px var(--primary-glow);} 50%{opacity:1;box-shadow:0 0 15px var(--primary-glow);} }
    @keyframes scanline { 0%{transform:translateY(-100%);} 100%{transform:translateY(400%);} }
    @keyframes fade-in { from{opacity:0;transform:translateY(4px);} to{opacity:1;transform:translateY(0);} }
    @keyframes blink { 0%,100%{opacity:1;} 50%{opacity:0;} }
    @keyframes float-desk { 0%,100%{transform:translateY(0px);} 50%{transform:translateY(-3px);} }
    @keyframes clock-tick { 0%,100%{transform:scale(1);} 50%{transform:scale(1.02);} }
    @keyframes glow-pulse { 0%,100%{box-shadow:0 0 10px rgba(129,236,255,0.2);} 50%{box-shadow:0 0 25px rgba(129,236,255,0.5);} }

    .pulse { animation: pulse-cyan 2s ease-in-out infinite; }
    .blink { animation: blink 1s step-end infinite; }
    .fade-in { animation: fade-in 0.3s ease forwards; }

    /* ══ HEADER ════════════════════════════════════ */
    .app-header { height:56px; background:rgba(12,20,30,0.9); backdrop-filter:blur(12px); border-bottom:1px solid rgba(129,236,255,0.1); display:flex; align-items:center; justify-content:space-between; padding:0 24px; z-index:100; flex-shrink:0; }
    .brand-name { font-family:var(--font-head); font-size:1.1rem; font-weight:700; color:var(--primary); letter-spacing:-0.02em; }
    .brand-icon { width: 36px; height: 36px; border-radius: 4px; padding: 2px; background: rgba(129,236,255,0.25); box-shadow:0 0 10px rgba(129,236,255,0.25); margin-right:8px; }
    .brand-sep { width:1px; height:16px; background:var(--surface-highest); margin:0 10px; }
    .brand-sub { font-size:0.65rem; font-weight:600; letter-spacing:0.15em; color:var(--on-surface-muted); text-transform:uppercase; }
    .header-actions { display:flex; align-items:center; gap:12px; }
    .btn { display:inline-flex; align-items:center; gap:6px; padding:6px 14px; font-size:0.65rem; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; cursor:pointer; border:none; font-family:var(--font-head); transition:all 0.2s; }
    .btn-primary { background:var(--primary); color:var(--on-primary); } .btn-primary:hover { box-shadow:0 0 20px var(--primary-glow); }
    .btn-ghost { background:transparent; color:var(--primary); border:1px solid rgba(129,236,255,0.25); } .btn-ghost:hover { box-shadow:0 0 15px var(--primary-glow); border-color:var(--primary); }
    .btn-secondary { background:transparent; color:var(--on-surface-dim); border:1px solid rgba(255,255,255,0.1); } .btn-secondary:hover { background:var(--surface-high); }
    .btn-gold { background:var(--secondary); color:#000; } .btn-gold:hover { box-shadow:0 0 20px var(--secondary-glow); }
    .status-dot { width:8px; height:8px; background:var(--emerald); position:relative; display:inline-block; }
    .status-dot::before { content:''; position:absolute; inset:0; background:var(--emerald); animation:pulse-cyan 1.5s ease-in-out infinite; }

    /* ══ LAYOUT ════════════════════════════════════ */
    .app-main { display:flex; flex:1; overflow:hidden; }

    /* ── LEFT SIDEBAR ──────────────────────────── */
    .sidebar-left { width:var(--left-panel-w); background:var(--surface-low); flex-shrink:0; overflow-y:auto; display:flex; flex-direction:column; }
    .sidebar-section { padding:18px 16px; }
    .sidebar-section.alt { background:var(--surface); }
    .section-label { display:flex; align-items:center; gap:8px; font-size:0.6rem; font-weight:700; letter-spacing:0.18em; text-transform:uppercase; color:var(--on-surface-muted); margin-bottom:14px; font-family:var(--font-head); }
    .section-label svg { color:var(--primary); flex-shrink:0; }

    /* Monitor bars */
    .monitor-item { margin-bottom:14px; }
    .monitor-row { display:flex; justify-content:space-between; margin-bottom:5px; }
    .monitor-key { font-size:0.6rem; color:var(--on-surface-muted); text-transform:uppercase; font-family:var(--font-mono); letter-spacing:0.1em; }
    .monitor-val { font-size:0.6rem; font-family:var(--font-mono); }
    .bar-track { height:5px; background:var(--surface-highest); overflow:hidden; }
    .bar-fill { height:100%; transition:width 1.5s; }

    /* OpenCode process list */
    .proc-list { display:flex; flex-direction:column; gap:6px; }
    .proc-item { background:var(--surface-highest); padding:8px 10px; display:flex; align-items:center; gap:10px; }
    .proc-icon { font-size:0.9rem; flex-shrink:0; }
    .proc-info { flex:1; min-width:0; }
    .proc-name { font-size:0.6rem; font-family:var(--font-mono); color:var(--on-surface-dim); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .proc-cpu { font-size:0.55rem; color:var(--on-surface-muted); margin-top:2px; }
    .proc-badge { font-size:0.5rem; font-weight:700; padding:1px 5px; text-transform:uppercase; flex-shrink:0; }
    .proc-badge.active { background:rgba(129,236,255,0.12); color:var(--primary); border:1px solid rgba(129,236,255,0.2); }
    .proc-badge.idle { background:var(--surface-bright); color:var(--on-surface-muted); border:1px solid rgba(255,255,255,0.06); }
    .no-proc { font-family:var(--font-mono); font-size:0.6rem; color:var(--on-surface-muted); padding:8px 0; }

    /* Sessions */
    .session-item { padding:10px 12px; cursor:pointer; transition:background 0.2s; margin-bottom:4px; }
    .session-item.active { background:rgba(129,236,255,0.06); border-left:2px solid var(--primary); padding-left:10px; }
    .session-item:hover:not(.active) { background:var(--surface-high); }
    .session-name { font-size:0.75rem; font-weight:600; color:var(--on-surface); }
    .session-id { font-size:0.6rem; font-family:var(--font-mono); color:var(--on-surface-muted); margin-top:2px; }
    .session-meta { display:flex; justify-content:space-between; margin-top:6px; font-size:0.55rem; color:var(--on-surface-muted); }

    /* Git */
    .git-box { background:rgba(0,0,0,0.25); padding:10px; font-family:var(--font-mono); font-size:0.65rem; }
    .git-branch { color:var(--emerald); margin-bottom:6px; font-weight:700; }
    .git-stat { display:flex; justify-content:space-between; color:var(--on-surface-dim); margin-bottom:6px; }
    .git-file { display:inline-block; background:rgba(16,185,129,0.1); color:var(--emerald); padding:1px 8px; font-size:0.6rem; margin-bottom:8px; }
    .commit-item { padding:8px 0; border-top:1px solid rgba(255,255,255,0.04); }
    .commit-hash { color:var(--primary); font-weight:700; font-size:0.6rem; }
    .commit-msg { color:var(--on-surface-dim); font-size:0.6rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px; }
    .commit-author { color:var(--on-surface-muted); font-size:0.55rem; margin-top:2px; }

    /* ── CENTER VIEWPORT ───────────────────────── */
    .viewport { flex:1; display:flex; flex-direction:column; overflow:hidden; background:var(--surface); }

    /* ══ 3D OFFICE SCENE ══════════════════════════ */
    .scene-area { flex:1; position:relative; overflow:hidden; background:#020810; perspective:1200px; }
    
    /* Deep space background */
    .scene-bg {
      position:absolute; inset:0;
      background:
        radial-gradient(ellipse at 20% 30%, rgba(129,236,255,0.04) 0%, transparent 50%),
        radial-gradient(ellipse at 80% 70%, rgba(100,100,200,0.06) 0%, transparent 50%),
        linear-gradient(180deg, #020810 0%, #050d18 50%, #020810 100%);
    }
    /* Grid floor */
    .floor-grid { position:absolute; inset:0; pointer-events:none; }
    .floor-grid::before {
      content:''; position:absolute; bottom:0; left:0; right:0; height:65%;
      background-image:
        linear-gradient(rgba(129,236,255,0.06) 1px, transparent 1px),
        linear-gradient(90deg, rgba(129,236,255,0.06) 1px, transparent 1px);
      background-size:60px 60px;
      transform:perspective(800px) rotateX(75deg);
      transform-origin:bottom center;
    }
    .floor-grid::after {
      content:''; position:absolute; bottom:0; left:0; right:0; height:65%;
      background:linear-gradient(to top, rgba(129,236,255,0.04) 0%, transparent 60%);
      transform:perspective(800px) rotateX(75deg);
      transform-origin:bottom center;
    }

    /* Scanline effect */
    .scanline-overlay { position:absolute; inset:0; pointer-events:none; overflow:hidden; }
    .scanline-overlay::after { content:''; position:absolute; top:0; left:0; right:0; height:35%; background:linear-gradient(to bottom, transparent, rgba(129,236,255,0.015), transparent); animation:scanline 6s linear infinite; }

    /* ══ 3D WORKSTATION DESKS (front-facing perspective) ══ */
    .desk-container {
      position:absolute;
      bottom: 18%;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 48px;
      align-items: flex-end;
      perspective: 900px;
    }

    /* Outer wrapper — gentle float, click target */
    .desk-3d {
      position: relative;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      animation: float-desk 5s ease-in-out infinite;
      transition: filter 0.25s, transform 0.2s;
      z-index: 5;
    }
    .desk-3d:nth-child(2) { animation-delay: -1.7s; }
    .desk-3d:nth-child(3) { animation-delay: -3.4s; }
    .desk-3d:hover { filter: brightness(1.2); z-index: 100 !important; }

    /* ── Hover tooltip — slides up, shows current task —— */
    .desk-tooltip {
      position: absolute;
      bottom: calc(100% + 14px);
      left: 50%;
      transform: translateX(-50%) translateY(6px);
      width: 210px;
      background: rgba(8,15,24,0.95);
      backdrop-filter: blur(14px);
      border: 1px solid rgba(129,236,255,0.3);
      box-shadow: 0 0 25px rgba(129,236,255,0.12), 0 8px 24px rgba(0,0,0,0.5);
      padding: 12px 14px;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.2s ease, transform 0.2s ease;
      z-index: 50;
    }
    .desk-3d:hover .desk-tooltip {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    .tooltip-tag { font-family:var(--font-mono); font-size:0.5rem; color:rgba(129,236,255,0.5); letter-spacing:0.18em; text-transform:uppercase; margin-bottom:6px; }
    .tooltip-task { font-family:var(--font-ui); font-size:0.72rem; color:var(--on-surface); line-height:1.45; margin-bottom:8px; font-weight:500; }
    .tooltip-id { font-family:var(--font-mono); font-size:0.6rem; color:var(--primary); display:flex; align-items:center; gap:6px; }
    .tooltip-status { display:flex; align-items:center; gap:6px; margin-top:6px; }
    .tooltip-dot { width:6px; height:6px; border-radius:50%; flex-shrink:0; }
    .tooltip-status-text { font-family:var(--font-mono); font-size:0.55rem; letter-spacing:0.1em; }
    /* Tooltip arrow */
    .desk-tooltip::after {
      content:'';
      position:absolute;
      top:100%; left:50%; transform:translateX(-50%);
      border:6px solid transparent;
      border-top-color: rgba(129,236,255,0.25);
    }

    /* The workstation card — front-facing, slight 3×D tilt */
    .workstation {
      width: 140px;
      position: relative;
      transform-style: preserve-3d;
      transform: rotateX(8deg);
      transition: transform 0.3s;
    }
    .desk-3d:hover .workstation { transform: rotateX(4deg); }

    /* Monitor */
    .ws-monitor-wrap {
      display: flex;
      justify-content: center;
      margin-bottom: -2px;
      position: relative;
    }
    .ws-monitor {
      width: 90px; height: 60px;
      background: #020a10;
      border: 2px solid;
      display: flex; align-items: center; justify-content: center;
      position: relative;
      overflow: hidden;
    }
    .ws-monitor-screen {
      font-family: var(--font-mono);
      font-size: 0.45rem;
      text-align: center;
      line-height: 1.6;
      letter-spacing: 0.05em;
      z-index: 1;
    }
    /* Scanline on monitor screen */
    .ws-monitor::before {
      content:'';
      position:absolute; inset:0;
      background: repeating-linear-gradient(0deg, rgba(0,0,0,0.15) 0px, rgba(0,0,0,0.15) 1px, transparent 1px, transparent 3px);
      pointer-events:none; z-index:2;
    }
    .ws-monitor-stand { width:4px; height:18px; background:rgba(129,236,255,0.15); margin:0 auto; }
    .ws-monitor-base  { width:28px; height:4px; background:rgba(129,236,255,0.12); margin:0 auto; }

    /* Desk surface */
    .ws-desk-surface {
      width: 140px; height: 26px;
      background: linear-gradient(180deg, #18293a 0%, #0c1e2c 100%);
      border: 1px solid rgba(129,236,255,0.15);
      position: relative;
      display: flex; align-items: flex-end; justify-content: space-between;
      padding: 0 8px 4px;
      box-shadow: 0 4px 0 #060e17, 0 5px 0 #04090f;
    }
    /* keyboard strip */
    .ws-keyboard { width:50px; height:8px; background:rgba(129,236,255,0.07); border:1px solid rgba(129,236,255,0.12); }
    /* coffee mug */
    .ws-mug { width:10px; height:13px; background:rgba(255,215,9,0.12); border:1px solid rgba(255,215,9,0.25); box-shadow:0 0 6px rgba(255,215,9,0.15); }

    /* Desk front ledge (left face illusion) */
    .ws-desk-ledge {
      width: 140px; height: 12px;
      background: linear-gradient(180deg, #0c1e2c 0%, #070e18 100%);
      border: 1px solid rgba(129,236,255,0.07);
      border-top: none;
    }

    /* ══ AGENT AVATARS — DiceBear Bottts + status ring ══ */
    .avatar-wrap {
      position: relative;
      display: inline-block;
      flex-shrink: 0;
    }
    /* The status ring uses mask to create a "cut-out" dot in the corner */
    .avatar-wrap img {
      display: block;
      border-radius: 4px;
      image-rendering: pixelated;
    }
    .avatar-ring {
      position: absolute;
      inset: -3px;
      border-radius: 6px;
      pointer-events: none;
    }
    .avatar-ring.active {
      box-shadow: 0 0 0 2px currentColor, 0 0 12px currentColor;
      animation: ring-pulse 2s ease-in-out infinite;
    }
    .avatar-ring.idle {
      box-shadow: 0 0 0 1px rgba(255,255,255,0.08);
    }
    /* Status dot in bottom-right using mask cutout technique */
    .avatar-dot {
      position: absolute;
      bottom: -3px;
      right: -3px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: currentColor;
      /* mask cuts out a circle of the parent under the dot */
      -webkit-mask: radial-gradient(circle 6px at 100% 100%, transparent 5px, white 6px);
      mask: radial-gradient(circle 6px at 100% 100%, transparent 5px, white 6px);
      box-shadow: 0 0 6px currentColor;
    }
    .avatar-dot.active { animation: dot-pulse 1.5s ease-in-out infinite; }
    @keyframes ring-pulse { 0%,100%{opacity:0.7;} 50%{opacity:1;} }
    @keyframes dot-pulse  { 0%,100%{transform:scale(1);} 50%{transform:scale(1.3);} }

    .ws-agent-avatar { text-align:center; margin-bottom:8px; }
    .ws-id {
      font-family:var(--font-mono); font-size:0.45rem; letter-spacing:0.14em;
      margin-top:5px; text-align:center;
    }
    .ws-status-dot { width:7px; height:7px; border-radius:50%; margin:4px auto 0; }

    /* ══ MUSIC PLAYER WIDGET — inline above event log ══ */
    #music-widget {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: var(--surface-low);
      border-top: 1px solid rgba(129,236,255,0.06);
    }
    #music-toggle {
      height: 36px;
      display: flex; align-items: center; gap: 8px;
      padding: 0 16px;
      cursor: pointer;
      font-family: var(--font-mono);
      font-size: 0.6rem;
      color: var(--primary);
      letter-spacing: 0.1em;
      user-select: none;
      background: var(--surface-high);
      border-bottom: 1px solid rgba(129,236,255,0.06);
      transition: background 0.15s;
    }
    #music-toggle:hover { background: rgba(129,236,255,0.05); }
    #music-toggle .music-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: var(--primary);
      animation: pulse-cyan 1.2s ease-in-out infinite;
      flex-shrink: 0;
    }
    #music-toggle .music-dot.paused { animation: none; background: #333; }
    #music-panel {
      overflow: hidden;
      display: none;
      flex-direction: column;
      background: rgba(6,10,18,0.6);
    }
    #music-panel.open { display: flex; }
    .music-panel-top {
      height: 2px;
      background: linear-gradient(90deg, var(--primary), var(--secondary));
      box-shadow: 0 0 8px var(--primary);
      flex-shrink: 0;
    }
    .music-track-info {
      padding: 8px 16px 4px;
    }
    .music-track-label { font-family:var(--font-mono); font-size:0.5rem; color:rgba(129,236,255,0.4); letter-spacing:0.15em; text-transform:uppercase; margin-bottom:3px; }
    .music-track-name {
      font-family: var(--font-ui);
      font-size: 0.7rem;
      color: var(--on-surface);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .music-controls {
      display: flex; align-items: center; gap: 8px;
      padding: 6px 16px 10px;
    }
    .music-btn {
      background: rgba(129,236,255,0.07);
      border: 1px solid rgba(129,236,255,0.15);
      color: var(--primary);
      cursor: pointer;
      width: 28px; height: 28px;
      display: flex; align-items: center; justify-content: center;
      font-size: 0.75rem;
      transition: all 0.15s;
      flex-shrink: 0;
    }
    .music-btn:hover { background: rgba(129,236,255,0.15); border-color: rgba(129,236,255,0.4); }
    .music-btn.primary { background: rgba(129,236,255,0.15); border-color: rgba(129,236,255,0.4); width:32px; height:32px; font-size:1rem; }
    #music-volume { flex:1; -webkit-appearance:none; height:2px; background:rgba(129,236,255,0.12); outline:none; border:none; cursor:pointer; }
    #music-volume::-webkit-slider-thumb { -webkit-appearance:none; width:10px; height:10px; border-radius:50%; background:var(--primary); box-shadow:0 0 6px var(--primary); }
    #music-progress-bar { height:2px; background:rgba(129,236,255,0.06); flex-shrink:0; }
    #music-progress-fill { height:100%; width:0%; background:linear-gradient(90deg,var(--primary),var(--secondary)); transition:width 0.5s linear; }
    #yt-iframe { position:absolute; width:1px; height:1px; opacity:0; pointer-events:none; }

    /* ══ Clock, badge, rest area ══════════════════ */
    .clock-widget {
      position:absolute; top:20px; right:30px;
      background:rgba(8,15,24,0.85); backdrop-filter:blur(10px);
      border:1px solid rgba(129,236,255,0.2);
      padding:16px 20px; text-align:center;
      box-shadow:0 0 30px rgba(129,236,255,0.1);
      animation:clock-tick 1s ease-in-out infinite;
    }
    .clock-time { font-family:var(--font-mono); font-size:1.8rem; font-weight:700; color:var(--primary); letter-spacing:0.1em; line-height:1; text-shadow:0 0 20px var(--primary); }
    .clock-date { font-family:var(--font-mono); font-size:0.55rem; color:var(--on-surface-muted); margin-top:6px; letter-spacing:0.15em; }
    .clock-label { font-size:0.5rem; color:rgba(129,236,255,0.4); text-transform:uppercase; letter-spacing:0.2em; margin-bottom:4px; font-family:var(--font-head); }

    /* System active badge */
    .sys-badge { position:absolute; top:20px; left:20px; background:rgba(0,0,0,0.6); backdrop-filter:blur(8px); border:1px solid rgba(129,236,255,0.2); padding:6px 12px; font-family:var(--font-mono); font-size:0.6rem; color:var(--primary); display:flex; align-items:center; gap:8px; box-shadow:0 0 15px rgba(129,236,255,0.1); }

    /* Rest area */
    .rest-area { position:absolute; right:20px; bottom:35%; width:80px; }
    .couch { width:70px; height:30px; background:rgba(40,30,60,0.8); border:1px solid rgba(100,80,160,0.3); transform:rotateX(60deg) rotateZ(-45deg); box-shadow:0 0 15px rgba(100,80,160,0.15); }
    .plant { position:absolute; top:-40px; right:0px; font-size:1.5rem; filter:drop-shadow(0 0 8px rgba(16,185,129,0.4)); }

    /* Sprites layer */
    #sprites { position:absolute; inset:0; pointer-events:none; }
    .sprite-overlay { position:absolute; display:flex; flex-direction:column; align-items:center; pointer-events:all; cursor:pointer; transition:transform 0.3s; }
    .sprite-overlay:hover { transform:scale(1.1); }

    /* Event Log */
    .event-log { height:220px; flex-shrink:0; background:var(--surface-low); display:flex; flex-direction:column; }
    .log-header { height:40px; padding:0 16px; display:flex; align-items:center; justify-content:space-between; background:var(--surface-high); flex-shrink:0; }
    .log-title { font-size:0.6rem; font-weight:700; letter-spacing:0.15em; color:var(--on-surface-muted); text-transform:uppercase; display:flex; align-items:center; gap:8px; font-family:var(--font-head); }
    .log-controls { display:flex; align-items:center; gap:8px; }

    /* Filter pills */
    .filter-pill { font-size:0.55rem; font-weight:700; padding:2px 8px; cursor:pointer; transition:all 0.15s; font-family:var(--font-mono); text-transform:uppercase; border:none; background:var(--surface-highest); color:var(--on-surface-muted); letter-spacing:0.08em; }
    .filter-pill:hover { color:var(--on-surface); }
    .filter-pill.active { background:rgba(129,236,255,0.12); color:var(--primary); box-shadow:0 0 8px rgba(129,236,255,0.15); }
    .filter-pill.yellow.active { background:rgba(236,201,75,0.12); color:#ECC94B; }
    .filter-pill.green.active  { background:rgba(16,185,129,0.12); color:var(--emerald); }
    .filter-pill.blue.active   { background:rgba(99,179,237,0.12); color:#63B3ED; }

    /* Log search input */
    .log-search { background:var(--surface-highest); border:none; color:var(--on-surface-dim); font-family:var(--font-mono); font-size:0.6rem; padding:3px 10px; width:140px; outline:none; }
    .log-search::placeholder { color:var(--on-surface-muted); }
    .log-search:focus { border-bottom:1px solid var(--primary); }

    .log-body { flex:1; overflow-y:auto; padding:10px 16px; font-family:var(--font-mono); font-size:0.68rem; }
    .log-row { display:flex; gap:12px; padding:3px 0; align-items:baseline; transition:background 0.1s; }
    .log-row:hover { background:rgba(255,255,255,0.02); }
    .log-row.hidden { display:none; }
    .log-ts { color:var(--on-surface-muted); flex-shrink:0; opacity:0.5; }
    .log-tag { font-weight:700; flex-shrink:0; font-size:0.6rem; }
    .log-tag.pre  { color:#ECC94B; }
    .log-tag.post { color:var(--emerald); }
    .log-tag.sub  { color:#63B3ED; }
    .log-tag.agent{ color:var(--primary); }
    .log-agent { color:var(--on-surface-muted); flex-shrink:0; opacity:0.7; }
    .log-msg { color:var(--on-surface-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

    /* ── RIGHT SIDEBAR ─────────────────────────── */
    .sidebar-right { width:var(--right-panel-w); background:var(--surface-low); flex-shrink:0; overflow-y:auto; align-self:stretch; }
    .panel-resizer { width:6px; cursor:col-resize; background:linear-gradient(to right, rgba(129,236,255,0.02), rgba(129,236,255,0.15), rgba(129,236,255,0.02)); flex-shrink:0; }
    .panel-resizer:hover { background:linear-gradient(to right, rgba(129,236,255,0.08), rgba(129,236,255,0.4), rgba(129,236,255,0.08)); }
    body.left-collapsed .sidebar-left, body.left-collapsed #left-resizer { display:none; }
    body.right-collapsed .sidebar-right, body.right-collapsed #right-resizer { display:none; }
    .agent-panel-header { height:44px; background:var(--surface-high); padding:0 16px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
    .agent-panel-title { font-size:0.6rem; font-weight:700; letter-spacing:0.15em; text-transform:uppercase; color:var(--on-surface-muted); display:flex; align-items:center; gap:8px; font-family:var(--font-head); }
    .agent-count { font-family:var(--font-mono); font-size:0.7rem; }
    .agent-count span { color:var(--primary); }
    .agents-list { padding:12px; display:flex; flex-direction:column; gap:8px; }

    /* Agent Card — icon-status version (no CPU/RAM bars) */
    .agent-card { background:var(--surface-high); position:relative; overflow:hidden; cursor:pointer; transition:background 0.2s; border:1px solid rgba(129,236,255,0.05); }
    .agent-card:hover { background:var(--surface-bright); border-color:rgba(129,236,255,0.18); }
    .desk-badge { position:absolute; top:0; right:0; font-family:var(--font-mono); font-size:0.5rem; color:var(--on-surface-muted); padding:4px 8px; background:var(--surface-highest); }
    .card-inner { padding:14px; }
    .card-top { display:flex; align-items:flex-start; gap:10px; margin-bottom:10px; }
    .card-pill { width:4px; height:36px; flex-shrink:0; }
    .card-info { flex:1; }
    .card-name { font-size:0.82rem; font-weight:700; color:var(--on-surface); font-family:var(--font-head); }
    .card-role { font-size:0.6rem; color:var(--on-surface-muted); margin-top:1px; }
    .card-badges { display:flex; gap:5px; margin-top:6px; flex-wrap:wrap; }
    .badge { font-size:0.5rem; font-weight:700; letter-spacing:0.06em; padding:2px 7px; text-transform:uppercase; font-family:var(--font-head); }
    .badge-working { background:rgba(129,236,255,0.1); color:var(--primary); border:1px solid rgba(129,236,255,0.2); }
    .badge-idle    { background:var(--surface-highest); color:var(--on-surface-muted); border:1px solid rgba(255,255,255,0.06); }
    .badge-offline { background:rgba(255,113,108,0.1); color:var(--error); border:1px solid rgba(255,113,108,0.2); }
    .card-task { font-size:0.68rem; color:var(--on-surface-dim); line-height:1.5; margin-bottom:8px; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
    .card-task .card-arrow { color:var(--primary); flex-shrink:0; margin-right:4px; display:inline; }
    .card-arrow { color:var(--primary); flex-shrink:0; margin-top:2px; }
    .card-file { font-family:var(--font-mono); font-size:0.6rem; color:rgba(129,236,255,0.6); background:rgba(0,0,0,0.35); padding:4px 10px; display:flex; align-items:center; gap:8px; margin-bottom:10px; }
    .card-file-prompt { opacity:0.35; }

    .card-meta-row { margin-top:10px; font-size:0.55rem; font-family:var(--font-mono); color:var(--on-surface-muted); display:flex; justify-content:space-between; }

    /* Icon status row (replaces CPU/RAM bars) */
    .card-icon-row { display:flex; align-items:center; justify-content:space-between; padding-top:8px; margin-top:4px; border-top:1px solid rgba(255,255,255,0.04); }
    .icon-stat { display:flex; align-items:center; gap:5px; font-size:0.55rem; color:var(--on-surface-muted); font-family:var(--font-mono); text-transform:uppercase; letter-spacing:0.06em; }
    .icon-stat svg { flex-shrink:0; }
    .icon-stat.active { color:var(--primary); }
    .icon-stat.gold { color:var(--secondary); }
    .icon-stat.green { color:var(--emerald); }

    /* ══ FOOTER ════════════════════════════════════ */
    .app-footer { height:32px; background:#020508; border-top:1px solid rgba(129,236,255,0.07); display:flex; align-items:center; justify-content:space-between; padding:0 20px; flex-shrink:0; font-family:var(--font-mono); font-size:0.6rem; }
    .footer-stat { display:flex; align-items:center; gap:6px; color:var(--on-surface-muted); }
    .footer-val.green { color:var(--emerald); font-weight:700; }
    .footer-val.cyan  { color:var(--primary); font-weight:700; }
    .footer-val.white { color:var(--on-surface); font-weight:700; }
    .threat-bars { display:flex; gap:3px; align-items:center; }
    .t-bar { width:10px; height:5px; } .t-bar.on { background:var(--emerald); } .t-bar.off { background:var(--surface-highest); }

    /* ══ MODALS ════════════════════════════════════ */
    .modal-backdrop { position:fixed; inset:0; background:rgba(2,5,8,0.85); backdrop-filter:blur(12px); z-index:500; display:none; align-items:center; justify-content:center; }
    .modal-backdrop.open { display:flex; }
    .dossier-modal { width:min(1600px,96vw); height:min(900px,94vh); background:rgba(8,15,24,0.94); backdrop-filter:blur(20px); border:1px solid rgba(129,236,255,0.22); box-shadow:0 0 60px rgba(129,236,255,0.07),0 40px 80px rgba(0,0,0,0.5); display:flex; flex-direction:column; animation:fade-in 0.25s ease; }
    .modal-neon-top { height:2px; background:var(--primary); box-shadow:0 0 20px var(--primary-glow); }
    .modal-header { padding:24px 32px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(129,236,255,0.07); }
    .modal-agent-info { display:flex; align-items:center; gap:16px; }
    .modal-emoji { font-size:3rem; line-height:1; }
    .modal-title { font-family:var(--font-head); font-size:1.5rem; font-weight:700; color:var(--on-surface); text-transform:uppercase; letter-spacing:-0.02em; }
    .modal-uid { font-family:var(--font-mono); font-size:0.6rem; color:rgba(129,236,255,0.45); text-transform:uppercase; letter-spacing:0.12em; margin-top:4px; }
    .modal-close { background:none; border:none; color:var(--on-surface-muted); cursor:pointer; font-size:1.4rem; padding:8px; transition:color 0.2s; } .modal-close:hover { color:var(--primary); }
    /* Modal body: NO outer scroll — inner columns handle their own scroll */
    .modal-body { flex:1; overflow:hidden; padding:32px; display:flex; flex-direction:column; min-height:0; }
    .stats-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:24px; flex-shrink:0; }
    .stat-box { background:var(--surface-low); border:1px solid rgba(255,255,255,0.04); padding:16px 20px; position:relative; overflow:hidden; }
    .stat-box-bg { position:absolute; right:-8px; bottom:-8px; font-size:3.5rem; opacity:0.04; }
    .stat-label { font-size:0.6rem; text-transform:uppercase; letter-spacing:0.12em; color:var(--on-surface-muted); margin-bottom:8px; }
    .stat-value { font-family:var(--font-mono); font-size:1.7rem; font-weight:700; color:var(--on-surface); }
    .stat-value.cyan { color:var(--primary); } .stat-value.gold { color:var(--secondary); }
    /* Grid: each column independently scrollable */
    .modal-grid { display:grid; grid-template-columns:260px 1fr; gap:28px; flex:1; min-height:0; overflow:hidden; }
    .modal-grid-col { display:flex; flex-direction:column; min-height:0; overflow:hidden; }
    .section-heading { font-family:var(--font-mono); font-size:0.6rem; color:rgba(129,236,255,0.4); letter-spacing:0.2em; text-transform:uppercase; margin-bottom:14px; display:flex; align-items:center; gap:10px; flex-shrink:0; }
    .section-heading::before { content:''; width:16px; height:1px; background:rgba(129,236,255,0.3); }
    /* Timeline: scrolls within its column */
    .timeline-wrap { flex:1; overflow-y:auto; min-height:0; }
    .timeline-wrap::-webkit-scrollbar { width:3px; } .timeline-wrap::-webkit-scrollbar-thumb { background:var(--surface-highest); }
    .timeline { position:relative; padding-left:24px; }
    .timeline::before { content:''; position:absolute; left:0; top:8px; bottom:0; width:1px; background:linear-gradient(to bottom, transparent, rgba(129,236,255,0.3) 20%, rgba(129,236,255,0.3) 80%, transparent); }
    .tl-item { position:relative; margin-bottom:12px; cursor:pointer; }
    .tl-dot { position:absolute; left:-28px; top:8px; width:8px; height:8px; background:var(--primary); box-shadow:0 0 10px var(--primary-glow); border-radius:50%; transition:transform 0.2s; }
    .tl-item:hover .tl-dot { transform:scale(1.5); }
    .tl-dot.gold { background:var(--secondary); box-shadow:0 0 8px var(--secondary-glow); }
    .tl-card { background:rgba(129,236,255,0.03); border:1px solid rgba(255,255,255,0.04); padding:10px 14px; transition:all 0.2s; }
    .tl-card:hover { background:rgba(129,236,255,0.07); border-color:rgba(129,236,255,0.25); }
    .tl-id { font-family:var(--font-mono); font-size:0.75rem; font-weight:700; color:var(--on-surface); }
    .tl-status { font-size:0.6rem; color:var(--on-surface-muted); margin-top:4px; display:flex; align-items:center; gap:6px; }
    .tl-dot-inline { width:6px; height:6px; border-radius:50%; display:inline-block; }
    .modal-footer { padding:16px 32px; background:rgba(0,0,0,0.2); border-top:1px solid rgba(255,255,255,0.04); display:flex; justify-content:flex-end; gap:12px; flex-shrink:0; }

    /* ══ RESPONSIVE / MOBILE ════════════════════════════ */
    @media (max-width: 900px) {
      .app-main { flex-direction: column; }
      .sidebar-left { width: 100%; flex-direction: row; flex-wrap: wrap; height: auto; overflow-x: auto; }
      .sidebar-section { flex: 1; min-width: 200px; }
      .sidebar-right { width: 100%; height: 280px; flex-shrink: 0; }
      .agents-list { flex-direction: row; flex-wrap: wrap; }
      .agent-card { min-width: 220px; flex: 1; }
      .viewport { flex: 1; min-height: 0; }
      .scene-area { min-height: 200px; }
      .event-log { height: 180px; }
      .modal-grid { grid-template-columns: 1fr; overflow-y: auto; }
      .modal-grid-col { min-height: auto; overflow: visible; }
      .timeline-wrap { max-height: 200px; }
      .stats-grid { grid-template-columns: 1fr 1fr; }
      .modal-body { overflow-y: auto; }
    }
    @media (max-width: 600px) {
      .app-header { padding: 0 12px; }
      .brand-sub { display: none; }
      .header-actions > button { padding: 5px 10px; }
      .sidebar-left { display: none; }
      .sidebar-right { width: 100%; height: 260px; }
      .app-footer { padding: 0 12px; }
      .footer-stat:not(:first-child) { display: none; }
      .dossier-modal { width: 100%; max-width: 100%; max-height: 95vh; margin: 10px; }
      .task-modal { width: 100%; max-width: 100%; max-height: 95vh; margin: 10px; }
      .modal-header { padding: 16px 20px; }
      .modal-emoji { font-size: 2rem; }
      .modal-title { font-size: 1.1rem; }
      .modal-body { padding: 16px; }
      .modal-footer { padding: 12px 20px; flex-wrap: wrap; gap: 8px; }
      .modal-footer .btn { flex: 1; justify-content: center; }
      .stats-grid { grid-template-columns: 1fr; }
      .log-controls { gap: 4px; }
      .log-search { width: 100px; }
      .clock-widget { top: 8px; right: 8px; padding: 10px 12px; }
      .clock-time { font-size: 1.2rem; }
      .event-log { height: 160px; }
    }

    /* Task modal */
    .task-backdrop { position:fixed; inset:0; background:rgba(2,5,8,0.9); backdrop-filter:blur(20px); z-index:600; display:none; align-items:center; justify-content:center; }
    .task-backdrop.open { display:flex; }
    .task-modal { background:rgba(8,15,24,0.96); border:1px solid rgba(255,215,9,0.28); box-shadow:0 0 60px rgba(255,215,9,0.07),0 40px 80px rgba(0,0,0,0.6); width:94%; max-width:1000px; max-height:92vh; display:flex; flex-direction:column; animation:fade-in 0.2s ease; }
    .task-neon-top { height:2px; background:var(--secondary); box-shadow:0 0 20px var(--secondary-glow); }
    .task-modal-header { padding:20px 28px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,215,9,0.08); }
    .task-modal-tag { font-family:var(--font-mono); font-size:0.65rem; color:var(--secondary); letter-spacing:0.15em; text-transform:uppercase; font-weight:700; }
    .task-modal-body { flex:1; overflow-y:auto; padding:28px; background:#050b10; }
    .task-title { font-family:var(--font-head); font-size:1.15rem; font-weight:700; color:var(--on-surface); margin-bottom:20px; line-height:1.35; }
    .task-desc { font-size:0.85rem; line-height:1.7; color:var(--on-surface-dim); }
    .task-desc h1,.task-desc h2,.task-desc h3 { font-family:var(--font-head); color:var(--on-surface); margin:20px 0 8px; }
    .task-desc p { margin-bottom:12px; }
    .task-desc code { font-family:var(--font-mono); font-size:0.8em; background:rgba(255,255,255,0.06); padding:1px 6px; color:var(--primary); }
    .task-desc pre { background:rgba(0,0,0,0.4); padding:16px; margin:12px 0; overflow-x:auto; border-left:2px solid rgba(129,236,255,0.3); }
    .task-desc pre code { background:none; padding:0; }
    .task-desc li { margin-left:20px; margin-bottom:4px; }
    .task-modal-footer { padding:16px 28px; background:rgba(0,0,0,0.3); border-top:1px solid rgba(255,255,255,0.04); display:flex; justify-content:space-between; align-items:center; flex-shrink:0; }

    /* Agent Control modal */
    .ctrl-backdrop { position:fixed; inset:0; background:rgba(2,8,14,0.86); backdrop-filter:blur(14px); z-index:700; display:none; align-items:center; justify-content:center; }
    .ctrl-backdrop.open { display:flex; }
    .ctrl-modal { width:min(1600px,96vw); height:min(900px,94vh); background:rgba(8,15,24,0.98); border:1px solid rgba(129,236,255,0.22); display:flex; flex-direction:column; }
    .ctrl-head { padding:14px 18px; border-bottom:1px solid rgba(129,236,255,0.12); display:flex; justify-content:space-between; align-items:center; }
    .ctrl-grid { flex:1; display:grid; grid-template-columns:260px 1fr 1fr; min-height:0; }
    .ctrl-col { min-height:0; overflow:auto; padding:14px; border-right:1px solid rgba(255,255,255,0.05); }
    .ctrl-col:last-child { border-right:none; }
    .ctrl-label { font-size:0.62rem; font-family:var(--font-mono); color:var(--on-surface-muted); text-transform:uppercase; letter-spacing:0.12em; margin-bottom:5px; }
    .ctrl-input, .ctrl-select, .ctrl-text { width:100%; background:#0a1622; border:1px solid rgba(129,236,255,0.2); color:var(--on-surface); padding:8px 10px; font-size:0.72rem; font-family:var(--font-mono); }
    .ctrl-text { min-height:86px; resize:vertical; }
    .ctrl-row { margin-bottom:10px; }
    .ctrl-actions { display:flex; gap:8px; flex-wrap:wrap; }
    .ctrl-list-item { padding:8px 10px; border:1px solid rgba(129,236,255,0.14); margin-bottom:7px; cursor:pointer; }
    .ctrl-list-item.active { background:rgba(129,236,255,0.08); border-color:rgba(129,236,255,0.35); }
    .ctrl-mini { font-size:0.6rem; color:var(--on-surface-muted); font-family:var(--font-mono); margin-top:2px; }
    .ctrl-pre { white-space:pre-wrap; font-family:var(--font-mono); font-size:0.66rem; color:var(--on-surface-dim); background:#08121d; border:1px solid rgba(255,255,255,0.06); padding:10px; max-height:320px; overflow:auto; }
    .prompt-row-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .prompt-quick { min-height:64px; max-height:110px; overflow:auto; }
    .prompt-backdrop { position:fixed; inset:0; background:rgba(2,8,14,0.86); backdrop-filter:blur(14px); z-index:760; display:none; align-items:center; justify-content:center; }
    .prompt-backdrop.open { display:flex; }
    .prompt-modal { width:min(1800px,98vw); height:min(940px,96vh); background:rgba(8,15,24,0.985); border:1px solid rgba(129,236,255,0.28); display:flex; flex-direction:column; }
    .prompt-head { padding:12px 14px; border-bottom:1px solid rgba(129,236,255,0.12); display:flex; justify-content:space-between; align-items:center; }
    .prompt-grid { flex:1; min-height:0; display:grid; grid-template-columns:260px 1fr 320px; }
    .prompt-col { min-height:0; overflow:auto; padding:12px; border-right:1px solid rgba(255,255,255,0.06); }
    .prompt-col:last-child { border-right:none; }
    .prompt-list-item { padding:8px; border:1px solid rgba(129,236,255,0.14); margin-bottom:6px; cursor:pointer; font-family:var(--font-mono); font-size:0.64rem; }
    .prompt-list-item:hover { background:rgba(129,236,255,0.08); }
    .prompt-list-item.active { background:rgba(129,236,255,0.14); border-color:rgba(129,236,255,0.45); }
    .prompt-help { font-family:var(--font-mono); font-size:0.58rem; color:var(--on-surface-muted); margin-top:4px; }
    .prompt-editor { width:100%; height:100%; min-height:420px; background:#07131f; border:1px solid rgba(129,236,255,0.22); color:var(--on-surface); padding:10px; font-family:var(--font-mono); font-size:0.7rem; resize:none; }
    .prompt-suggest { width:100%; background:#0a1622; border:1px solid rgba(129,236,255,0.2); color:var(--on-surface); padding:8px; font-size:0.7rem; font-family:var(--font-mono); }
    .ins-backdrop { position:fixed; inset:0; background:rgba(2,8,14,0.86); backdrop-filter:blur(14px); z-index:770; display:none; align-items:center; justify-content:center; }
    .ins-backdrop.open { display:flex; }
    .ins-modal { width:min(1100px,95vw); height:min(760px,92vh); background:rgba(8,15,24,0.985); border:1px solid rgba(129,236,255,0.28); display:flex; flex-direction:column; }
    .ins-head { padding:12px 14px; border-bottom:1px solid rgba(129,236,255,0.12); display:flex; justify-content:space-between; align-items:center; }
    .ins-body { flex:1; min-height:0; padding:12px; overflow:auto; }
    .ins-pre { width:100%; height:100%; background:#07131f; border:1px solid rgba(129,236,255,0.22); color:var(--on-surface); padding:10px; font-family:var(--font-mono); font-size:0.68rem; overflow:auto; white-space:pre-wrap; }
    .ins-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(320px,1fr)); gap:10px; align-content:start; }
    .ins-card { background:#0a1622; border:1px solid rgba(129,236,255,0.18); padding:8px; }
    .ins-card-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; }
    .ins-card-title { font-family:var(--font-head); font-size:0.78rem; color:var(--primary); }
    .ins-pill { font-family:var(--font-mono); font-size:0.56rem; padding:2px 6px; border:1px solid rgba(129,236,255,0.35); color:var(--on-surface-dim); }
    .ins-meta { font-family:var(--font-mono); font-size:0.58rem; color:var(--on-surface-muted); margin-bottom:4px; word-break:break-all; line-height:1.25; }
    .ins-kv { display:grid; grid-template-columns:1fr auto; gap:2px 8px; font-family:var(--font-mono); font-size:0.6rem; margin-bottom:6px; }
    .ins-kv-key { color:var(--on-surface-muted); }
    .ins-kv-val { color:var(--on-surface); }
    .ins-sub { font-family:var(--font-head); font-size:0.6rem; color:var(--secondary); margin:6px 0 3px; }
    .ins-events { max-height:112px; overflow:auto; border:1px solid rgba(255,255,255,0.07); background:#08121d; padding:5px; font-family:var(--font-mono); font-size:0.58rem; }
    .ins-event { margin-bottom:2px; color:var(--on-surface-dim); line-height:1.2; }
    .ins-lock { max-height:100px; overflow:auto; border:1px solid rgba(255,255,255,0.07); background:#08121d; padding:5px; font-family:var(--font-mono); font-size:0.58rem; color:var(--on-surface-dim); white-space:pre-wrap; line-height:1.2; }
    .kv-list { border:1px solid rgba(129,236,255,0.14); padding:8px; background:#08121d; max-height:220px; overflow:auto; }
    .kv-row { display:grid; grid-template-columns:220px 1fr auto; gap:6px; margin-bottom:6px; }
    .kv-row:last-child { margin-bottom:0; }
    .kv-del { padding:6px 10px; }
    .kv-key-locked { opacity:0.75; }
    .working-dir-row { display:flex; gap:6px; }
    .working-dir-row .ctrl-select { flex:1; min-width:0; }
    .folder-backdrop { position:fixed; inset:0; background:rgba(2,8,14,0.88); backdrop-filter:blur(14px); z-index:800; display:none; align-items:center; justify-content:center; }
    .folder-backdrop.open { display:flex; }
    .folder-modal { width:min(760px,94vw); max-height:min(82vh,760px); background:rgba(8,15,24,0.98); border:1px solid rgba(129,236,255,0.22); display:flex; flex-direction:column; }
    .folder-head { padding:14px 18px; border-bottom:1px solid rgba(129,236,255,0.12); display:flex; justify-content:space-between; align-items:center; gap:10px; }
    .folder-path { font-family:var(--font-mono); font-size:0.68rem; color:var(--primary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .folder-toolbar { display:flex; gap:8px; flex-wrap:wrap; }
    .folder-body { padding:14px; overflow:auto; min-height:0; }
    .folder-list { display:flex; flex-direction:column; gap:6px; }
    .folder-item { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid rgba(129,236,255,0.12); background:#08121d; cursor:pointer; }
    .folder-item:hover { background:rgba(129,236,255,0.06); border-color:rgba(129,236,255,0.28); }
    .folder-item-name { font-family:var(--font-mono); font-size:0.72rem; color:var(--on-surface); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .folder-item-meta { font-family:var(--font-mono); font-size:0.55rem; color:var(--on-surface-muted); }
    .label-with-tip { display:inline-flex; align-items:center; gap:4px; }
    .info-tip-wrap { position:relative; display:inline-flex; align-items:center; justify-content:center; width:16px; height:16px; flex:0 0 auto; margin-left:6px; cursor:help; outline:none; }
    .label-with-tip .info-tip-wrap { margin-left:0; }
    .info-tip-wrap img { width:16px; height:16px; display:block; opacity:0.92; }
    .info-tip-wrap:hover img,
    .info-tip-wrap:focus-visible img { opacity:1; filter:drop-shadow(0 0 8px rgba(129,236,255,0.28)); }
    .info-tip-wrap::after,
    .info-tip-wrap::before { content:none; }
    .global-info-tooltip {
      position: fixed;
      top: 0;
      left: 0;
      display: none;
      max-width: 320px;
      padding: 8px 10px;
      border: 1px solid rgba(129,236,255,0.18);
      border-radius: 8px;
      background: rgba(6,12,20,0.98);
      color: var(--on-surface);
      font-family: var(--font-mono);
      font-size: 0.58rem;
      line-height: 1.35;
      letter-spacing: 0.02em;
      text-transform: none;
      white-space: normal;
      word-break: break-word;
      pointer-events: none;
      z-index: 99999;
      box-shadow: 0 10px 24px rgba(0,0,0,0.45);
      opacity: 0;
      transition: opacity 0.12s ease, transform 0.12s ease;
    }
    .global-info-tooltip.show { display:block; opacity:1; }
    .global-info-tooltip[data-placement="top"]::after,
    .global-info-tooltip[data-placement="bottom"]::after {
      content:"";
      position:absolute;
      left:50%;
      transform:translateX(-50%);
      border:6px solid transparent;
    }
    .global-info-tooltip[data-placement="top"]::after {
      bottom:-12px;
      border-top-color:rgba(129,236,255,0.18);
    }
    .global-info-tooltip[data-placement="bottom"]::after {
      top:-12px;
      border-bottom-color:rgba(129,236,255,0.18);
    }
    .folder-empty { padding:12px; color:var(--on-surface-muted); font-family:var(--font-mono); font-size:0.68rem; }
  </style>
</head>
<body>

  <!-- HEADER -->
  <header class="app-header">
    <div style="display:flex;align-items:center">
      <img src="/assets/logo.ico" alt="Agent Control" class="brand-icon"/>
      <span class="brand-name">AGENT CONTROL</span>
      <div class="brand-sep"></div>
      <span class="brand-sub">Operations Console <span style="opacity:0.5;font-size:0.55rem">v0.1</span></span>
    </div>
    <div class="header-actions">
      <button class="btn btn-ghost" onclick="openCtrl()">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 12h18M12 3v18"/></svg>
        CONTROL PLANE
        <span class="info-tip-wrap" tabindex="0" data-tip="Agent tanımı, provider, görev kaynağı ve prompt ayarlarını yönetir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span>
      </button>
      <button class="btn btn-ghost" onclick="openConfigModal()">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15.5A3.5 3.5 0 1012 8.5a3.5 3.5 0 000 7z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.2a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 01-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.2a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 012.8-2.8l.1.1a1.7 1.7 0 001.9.3h.1A1.7 1.7 0 0010.2 3V3a2 2 0 114 0v.2a1.7 1.7 0 001 1.5h.1a1.7 1.7 0 001.9-.3l.1-.1a2 2 0 012.8 2.8l-.1-.1a1.7 1.7 0 00-.3 1.9v.1a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.2a1.7 1.7 0 00-1.5 1z"/></svg>
        CONFIGURE
        <span class="info-tip-wrap" tabindex="0" data-tip="Runtime settings, secrets ve inspector alanlarını açar."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span>
      </button>
      <button class="btn btn-ghost" onclick="openPromptEditor()">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 113 3L7 19l-4 1 1-4z"/></svg>
        PROMPT EDITOR
        <span class="info-tip-wrap" tabindex="0" data-tip="Prompt dosyalarını, suggestion havuzunu ve AI iyileştirme akışını yönetir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span>
      </button>
      <button class="btn btn-secondary" onclick="resetDashboard()">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07" stroke-linecap="round"/></svg>
        RESET
      </button>
      <button class="btn btn-ghost" onclick="togglePanel('left')">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 6l-6 6 6 6"/></svg>
        LEFT PANEL
      </button>
      <button class="btn btn-ghost" onclick="togglePanel('right')">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg>
        RIGHT PANEL
      </button>
      <div style="width:1px;height:16px;background:var(--surface-highest)"></div>
      <div style="display:flex;align-items:center;gap:8px;font-size:0.65rem;font-family:var(--font-mono)">
        <div class="status-dot"></div>
        <span style="color:var(--emerald);font-weight:700">CONNECTED</span>
        <span style="color:var(--on-surface-muted)">AI: <span style="color:var(--primary)">ON</span></span>
      </div>
    </div>
  </header>

  <main class="app-main">

    <!-- LEFT SIDEBAR -->
    <aside class="sidebar-left">

      <!-- System Monitor + Agent processes -->
      <div class="sidebar-section">
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" stroke-linecap="round" stroke-linejoin="round"/></svg>
          System Monitor
        </div>
        <div class="monitor-item">
          <div class="monitor-row"><span class="monitor-key">RAM</span><span class="monitor-val" id="sys-ram" style="color:var(--on-surface)">—</span></div>
          <div class="bar-track"><div class="bar-fill" id="sys-ram-bar" style="width:0%;background:rgba(129,236,255,0.5)"></div></div>
        </div>
        <div class="monitor-item">
          <div class="monitor-row"><span class="monitor-key">CPU</span><span class="monitor-val" id="sys-cpu" style="color:var(--emerald)">—</span></div>
          <div class="bar-track"><div class="bar-fill" id="sys-cpu-bar" style="width:0%;background:var(--emerald)"></div></div>
        </div>
      </div>

      <!-- Agent Processes -->
      <div class="sidebar-section alt">
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" stroke-linecap="round"/></svg>
          Agent Processes
          <span id="oc-indicator" style="margin-left:auto;width:6px;height:6px;background:var(--on-surface-muted);border-radius:50%;display:inline-block"></span>
        </div>
        <div class="proc-list" id="proc-list">
          <div class="no-proc">Scanning processes...</div>
        </div>
      </div>

      <!-- Native Services (launchctl) -->
      <div class="sidebar-section">
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M13 10V3L4 14h7v7l9-11h-7z" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Native Services
        </div>
        <div class="proc-list" id="native-services">
          <div class="no-proc">Monitoring launchctl...</div>
        </div>
      </div>

      <!-- Sessions -->
      <div class="sidebar-section">
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" stroke-linecap="round"/></svg>
          Sessions <span style="color:var(--primary);margin-left:4px">(3)</span>
        </div>
        <div class="session-item active">
          <div class="session-name">Simulation</div>
          <div class="session-id">sim_session_123</div>
          <div class="session-meta"><span>30 events</span><span>1m ago</span></div>
        </div>
        <div class="session-item">
          <div class="session-name" style="font-style:italic;color:var(--on-surface-muted)">voxel-world</div>
          <div class="session-id">7e360081-28f0...</div>
        </div>
      </div>

      <!-- Git Status -->
      <div class="sidebar-section alt">
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" stroke-linecap="round"/></svg>
          Git Status
        </div>
        <div class="git-box">
          <div class="git-branch">main</div>
          <div class="git-stat"><span>CHANGED (1)</span><span style="color:var(--emerald)">1 staged</span></div>
          <div class="git-file">models.glsl</div>
          <div class="commit-item">
            <div class="commit-hash">794e178</div>
            <div class="commit-msg">feat(frames): implement seamless merged picture frames</div>
      <div class="commit-author">Agent Control • 29m ago</div>
          </div>
        </div>
      </div>
    </aside>

    <div id="left-resizer" class="panel-resizer" title="Resize left panel"></div>

    <!-- CENTER VIEWPORT: 3D OFFICE -->
    <section class="viewport">
      <div class="scene-area" id="scene">
        <div class="scene-bg"></div>
        <div class="floor-grid"></div>
        <div class="scanline-overlay"></div>

        <!-- 3D Clock Widget (top right) -->
        <div class="clock-widget">
          <div class="clock-label">UTC TIME</div>
          <div class="clock-time" id="clock-time">00:00:00</div>
          <div class="clock-date" id="clock-date">SUN · APR 12 · 2026</div>
        </div>

        <!-- System Active badge -->
        <div class="sys-badge">
          <span style="width:6px;height:6px;background:var(--primary);border-radius:50%;animation:pulse-cyan 1.5s infinite"></span>
          SYS_ACTIVE: TRUE
        </div>

        <!-- 3D Desk cluster -->
        <div class="desk-container" id="desk-container">
          <!-- Desks rendered by JS -->
        </div>

        <!-- Rest area (couch + plant) -->
        <div class="rest-area">
          <div class="plant">🌿</div>
          <div class="couch"></div>
          <div style="font-family:var(--font-mono);font-size:0.4rem;color:rgba(100,80,160,0.5);margin-top:4px;text-align:center">BREAK ZONE</div>
        </div>

        <!-- Floating HUD: mini agent bubbles if wandering -->
        <div id="sprites"></div>
      </div>

      <!-- Music player: inline above event log -->
      <div id="music-widget">
        <div id="music-panel">
          <div class="music-panel-top"></div>
          <div id="music-progress-bar"><div id="music-progress-fill"></div></div>
          <div class="music-track-info">
            <div class="music-track-label">▸ NOW PLAYING · FOCUS MODE</div>
            <div class="music-track-name" id="music-track-name">Lofi Hip Hop Radio — beats to relax / study 🎧</div>
          </div>
          <div class="music-controls">
            <button class="music-btn primary" id="btn-play" onclick="ytToggle()">▶</button>
            <input type="range" id="music-volume" min="0" max="100" value="40" oninput="ytVolume(this.value)">
            <span style="font-family:var(--font-mono);font-size:0.55rem;color:var(--on-surface-muted);min-width:24px;text-align:right" id="music-vol-label">40</span>
          </div>
        </div>
        <div id="music-toggle" onclick="toggleMusic()">
          <div class="music-dot paused" id="music-dot"></div>
          <span id="music-toggle-label">FOCUS MUSIC</span>
          <span style="margin-left:auto;opacity:0.4;font-size:0.55rem" id="music-chevron">▲</span>
        </div>
      </div>

      <!-- Event Log with Filters -->
      <div class="event-log">
        <div class="log-header">
          <div class="log-title">
            <span style="color:var(--primary)">⚡</span> Event Log
            <span id="log-count" style="color:var(--on-surface-muted);font-weight:400;font-family:var(--font-mono);font-size:0.55rem">0</span>
          </div>
          <div class="log-controls">
            <!-- Filter pills -->
            <button class="filter-pill active" data-filter="all" onclick="setFilter('all',this)">ALL</button>
            <button class="filter-pill yellow" data-filter="pre" onclick="setFilter('pre',this)">PRE</button>
            <button class="filter-pill green"  data-filter="post" onclick="setFilter('post',this)">POST</button>
            <button class="filter-pill blue"   data-filter="sub" onclick="setFilter('sub',this)">AGENT</button>
            <!-- Search -->
            <input class="log-search" id="log-search" placeholder="🔍 filter logs..." oninput="applyLogFilter()" />
          </div>
        </div>
        <div class="log-body" id="log-body"></div>
      </div>
    </section>

    <!-- RIGHT SIDEBAR: Agent State (icon-status, no cpu/ram bars) -->
    <div id="right-resizer" class="panel-resizer" title="Resize right panel"></div>
    <aside class="sidebar-right">
      <div class="agent-panel-header">
        <div class="agent-panel-title">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M13 10V3L4 14h7v7l9-11h-7z" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Agent State
        </div>
        <div class="agent-count"><span id="agent-count">0</span> active</div>
      </div>
      <div class="agents-list" id="agents-list"></div>
    </aside>
  </main>

  <!-- FOOTER -->
  <footer class="app-footer">
    <div style="display:flex;align-items:center;gap:20px">
      <div class="footer-stat">HEALTH: <span class="footer-val green" id="footer-health" style="margin-left:6px">OPTIMAL</span></div>
      <div class="footer-stat">ACTIVE: <span class="footer-val cyan" id="footer-active" style="margin-left:6px">0</span></div>
      <div class="footer-stat">WORKING: <span class="footer-val white" id="footer-working" style="margin-left:6px">0</span></div>
      <div class="footer-stat">BLOCKED: <span class="footer-val white" id="footer-blocked" style="margin-left:6px">0</span></div>
      <div class="footer-stat">EVENTS: <span class="footer-val cyan" id="footer-events" style="margin-left:6px">0</span></div>
    </div>
    <div style="display:flex;align-items:center;gap:16px">
      <div class="footer-stat">THREAT:
        <div class="threat-bars" style="margin-left:6px">
          <div class="t-bar on"></div><div class="t-bar off"></div><div class="t-bar off"></div>
        </div>
        <span class="footer-val green" style="margin-left:6px">MINIMAL</span>
      </div>
      <div style="width:1px;height:12px;background:var(--surface-highest)"></div>
      <div class="footer-stat">CONTACT: <a href="mailto:serifcolakel0@gmail.com" class="footer-val white" style="margin-left:6px;text-decoration:none">serifcolakel0@gmail.com</a></div>
      <div style="width:1px;height:12px;background:var(--surface-highest)"></div>
      <div class="footer-stat">UTC: <span class="footer-val white" id="footer-utc" style="margin-left:6px">00:00:00</span></div>
    </div>
  </footer>

  <!-- Hidden YT player -->
  <div id="yt-iframe"></div>

  <!-- DOSSIER MODAL -->
  <div class="modal-backdrop" id="dossier-backdrop" onclick="closeDossier()">
    <div class="dossier-modal" onclick="event.stopPropagation()">
      <div class="modal-neon-top"></div>
      <div class="modal-header">
        <div class="modal-agent-info">
          <div class="modal-emoji" id="d-emoji" style="width:80px;height:80px;flex-shrink:0"></div>
          <div>
            <div class="modal-title" id="d-name">AGENT</div>
            <div class="modal-uid" id="d-uid">IDENT_UID: 000-ALPHA</div>
          </div>
          <span id="d-status-badge" style="margin-left:12px"></span>
        </div>
        <button class="modal-close" onclick="closeDossier()">✕</button>
      </div>
      <div class="modal-body">
        <div class="stats-grid" id="d-stats"></div>
        <div class="modal-grid">
          <!-- LEFT COL: Operation timeline — scrolls independently -->
          <div class="modal-grid-col">
            <div class="section-heading">OPERATION_LOG_SEQUENCE</div>
            <div class="timeline-wrap">
              <div class="timeline" id="d-timeline"></div>
            </div>
          </div>
          <!-- RIGHT COL: Live terminal — scrolls independently -->
          <div class="modal-grid-col">
            <div class="section-heading">LIVE_TERMINAL_FEED</div>
            <div id="d-terminal" style="flex:1;overflow-y:auto;min-height:0;background:rgba(0,0,0,0.4);border:1px solid rgba(255,255,255,0.04);padding:16px;font-family:var(--font-mono);font-size:0.65rem;color:var(--on-surface-muted);line-height:1.6"></div>
          </div>
        </div>
      </div>
      <div class="modal-footer" id="d-footer"></div>
    </div>
  </div>

  <!-- TASK DETAIL MODAL -->
  <div class="task-backdrop" id="task-backdrop" onclick="closeTask()">
    <div class="task-modal" onclick="event.stopPropagation()">
      <div class="task-neon-top"></div>
      <div class="task-modal-header">
        <div>
          <div class="task-modal-tag" id="t-id">TASK_DETAIL_VIEW</div>
          <div style="font-family:var(--font-mono);font-size:0.55rem;color:var(--on-surface-muted);margin-top:3px">Linear API · Agent Control Workspace</div>
        </div>
        <button class="modal-close" onclick="closeTask()" style="color:var(--secondary)">✕</button>
      </div>
      <div class="task-modal-body">
        <div id="t-body" class="task-desc"><div style="color:var(--on-surface-muted);font-family:var(--font-mono)">FETCHING SEQUENCE DATA...<span class="blink">_</span></div></div>
      </div>
      <div class="task-modal-footer">
        <div style="font-family:var(--font-mono);font-size:0.6rem;color:var(--on-surface-muted)">Linear API v2 · Agent Control Workspace</div>
        <a id="t-linear-link" href="#" target="_blank" class="btn btn-gold" style="text-decoration:none">VIEW ON LINEAR ↗</a>
      </div>
    </div>
  </div>

  <!-- AGENT CONTROL MODAL -->
  <div class="ctrl-backdrop" id="ctrl-backdrop" onclick="closeCtrl()">
    <div class="ctrl-modal" onclick="event.stopPropagation()">
      <div class="ctrl-head">
        <div class="label-with-tip" style="font-family:var(--font-head);font-weight:700;color:var(--primary)">AGENT CONTROL PLANE <span class="info-tip-wrap" tabindex="0" data-tip="Agent konfigürasyonlarını düzenleyip servis aksiyonlarını tetikleyin."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
        <button class="btn btn-secondary" onclick="closeCtrl()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE</button>
      </div>
      <div class="ctrl-grid">
        <div class="ctrl-col">
          <div class="ctrl-actions" style="margin-bottom:10px">
            <button class="btn btn-primary" onclick="newAgentForm()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>NEW</button>
            <button class="btn btn-secondary" onclick="loadCtrlAgents()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>REFRESH</button>
          </div>
          <div id="ctrl-agent-list"></div>
        </div>
        <div class="ctrl-col">
          <div class="ctrl-row"><div class="ctrl-label">ID</div><input id="c-id" class="ctrl-input"/></div>
          <div class="ctrl-row"><div class="ctrl-label">Role</div><input id="c-role" class="ctrl-input"/></div>
          <div class="ctrl-row"><div class="ctrl-label">Provider</div>
            <select id="c-provider" class="ctrl-select">
              <option value="cli">cli</option><option value="claude">claude</option><option value="openai">openai</option><option value="noop">noop</option>
            </select>
          </div>
          <div class="ctrl-row"><div class="ctrl-label">CLI Tool</div>
            <select id="c-cli-tool" class="ctrl-select">
              <option value="codex">codex</option><option value="claude">claude</option><option value="gemini">gemini</option><option value="opencode">opencode</option>
            </select>
          </div>
          <div class="ctrl-row">
            <div class="ctrl-label">CLI Command</div>
            <input id="c-cli-command" class="ctrl-input" placeholder='codex exec "$(cat {prompt_file})"'/>
            <div class="ctrl-mini">{prompt_file} zorunlu</div>
          </div>
          <div class="ctrl-row"><div class="ctrl-label">Model</div><input id="c-model" class="ctrl-input" placeholder="optional"/></div>
          <div class="ctrl-row"><div class="ctrl-label">Launchd Mode</div>
            <select id="c-launchd-mode" class="ctrl-select">
              <option value="daemon">daemon</option><option value="job">job</option>
            </select>
          </div>
          <div class="ctrl-row" id="row-start-interval" style="display:none"><div class="ctrl-label">StartInterval (sec)</div><input id="c-start-interval" class="ctrl-input" type="number" min="0" step="1" placeholder="300"/></div>
          <div class="ctrl-row"><div class="ctrl-label">Launchd Label Prefix</div><input id="c-label-prefix" class="ctrl-input" placeholder="com.agentctrl"/></div>
          <div class="ctrl-row">
            <div class="ctrl-label">Working Dir</div>
            <div class="working-dir-row">
              <select id="c-working-dir" class="ctrl-select"></select>
              <button class="btn btn-ghost" onclick="pickWorkingDir()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/></svg>BROWSE</button>
            </div>
          </div>
        </div>
        <div class="ctrl-col">
          <div class="ctrl-row">
            <div class="ctrl-label">Task Source</div>
            <select id="c-task-source-type" class="ctrl-select" onchange="onTaskSourceTypeChange()">
              <option value="local">local</option>
              <option value="github">github</option>
              <option value="linear">linear</option>
            </select>
          </div>
          <div class="ctrl-row" id="row-task-source-local">
            <div class="ctrl-label">Task Source Folder</div>
            <div class="working-dir-row">
              <input id="c-task-source-local" class="ctrl-input" placeholder="./tasks"/>
              <button class="btn btn-ghost" onclick="pickTaskSourceDir()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/></svg>BROWSE</button>
            </div>
          </div>
          <div class="ctrl-row" id="row-task-source-github" style="display:none">
            <div class="ctrl-label">GitHub Repo</div>
            <input id="c-task-source-github" class="ctrl-input" placeholder="owner/repo"/>
          </div>
          <div class="ctrl-row" id="row-task-source-linear" style="display:none">
            <div class="ctrl-label">Linear Team</div>
            <input id="c-task-source-linear" class="ctrl-input" placeholder="TEAM_KEY"/>
          </div>
          <div class="ctrl-row"><div class="ctrl-label">Python Bin</div><input id="c-python-bin" class="ctrl-input" placeholder="/usr/bin/python3"/></div>
          <div class="ctrl-row"><div class="ctrl-label">Runner Path</div><input id="c-runner-path" class="ctrl-input" placeholder="/abs/path/runner.py"/></div>
          <div class="ctrl-row">
            <div class="ctrl-label">
              Run Without Tasks
              <span class="info-tip-wrap" tabindex="0" data-tip="Aktifse tracker task bulamasa bile agent prompt-only cycle çalıştırır. Bunun çalışması için agent prompt/instruction alanı dolu olmalıdır. Agent bazlıdır."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-family:var(--font-mono);font-size:0.7rem;color:var(--on-surface-muted);">
              <input id="c-run-without-tasks" type="checkbox"/>
              Autonomous prompt cycle
            </label>
          </div>
          <div class="ctrl-row">
            <div class="ctrl-label">Prompt File <span class="info-tip-wrap" tabindex="0" data-tip="Seçili agent için prompt dosyası yolu."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
            <div id="ctrl-prompt-path" class="ctrl-mini" style="margin-bottom:8px; word-break:break-all; color:var(--primary)">-</div>
          </div>
          <div class="ctrl-row">
            <div class="prompt-row-head">
              <div class="ctrl-label" style="margin:0">Agent Docs (AGENTS.md)</div>
              <button class="btn btn-ghost" onclick="openPromptEditor('docs')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 113 3L7 19l-4 1 1-4z"/></svg>EDITOR</button>
            </div>
            <div id="ctrl-docs-path" class="ctrl-mini" style="margin-bottom:8px; word-break:break-all; color:var(--primary)">-</div>
            <textarea id="c-docs" class="ctrl-text prompt-quick" placeholder="AGENTS.md içeriği..."></textarea>
          </div>
          <div class="ctrl-row">
            <div class="prompt-row-head">
              <div class="ctrl-label" style="margin:0">Prompt Instruction</div>
              <button class="btn btn-ghost" onclick="openPromptEditor()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 113 3L7 19l-4 1 1-4z"/></svg>EDITOR</button>
            </div>
            <textarea id="c-prompt" class="ctrl-text prompt-quick" placeholder="Prompt özeti..."></textarea>
          </div>
          <div class="ctrl-actions" style="margin-top:15px">
            <button class="btn btn-primary" onclick="saveAgent()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>SAVE</button>
            <button class="btn btn-secondary" onclick="duplicateAgent()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"></path></svg>DUPLICATE</button>
            <button class="btn btn-secondary" onclick="deleteAgent()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>DELETE</button>
          </div>
          <div id="ctrl-status" class="ctrl-mini" style="margin-top:10px"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- CONFIGURATION MODAL -->
  <div class="ctrl-backdrop" id="cfg-backdrop" onclick="closeConfigModal()">
    <div class="ctrl-modal" onclick="event.stopPropagation()">
      <div class="ctrl-head">
        <div class="label-with-tip" style="font-family:var(--font-head);font-weight:700;color:var(--primary)">CONFIGURATION <span class="info-tip-wrap" tabindex="0" data-tip="Sistem genelinde runtime/secrets ayarlarını yönetir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
        <button class="btn btn-secondary" onclick="closeConfigModal()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE</button>
      </div>
      <div class="ctrl-grid" style="grid-template-columns:1fr 1fr;">
        <div class="ctrl-col">
          <div class="ctrl-label">Runtime Settings <span class="info-tip-wrap" tabindex="0" data-tip="Tüm agent'lara env olarak enjekte edilen genel ayarlar."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span><span class="info-tip-wrap" tabindex="0" data-tip="Prompt'larda {{KEY}} formatında kullanılan değişkenler, buradaki settings ve secrets değerleriyle otomatik olarak değiştirilir. Örn: {{TARGET_REPO_DIR}}, {{LINEAR_API_KEY}}"><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
          <div id="ctrl-settings-list" class="kv-list"></div>
          <div class="ctrl-actions" style="margin-top:6px">
            <button class="btn btn-ghost" onclick="addKvRow('ctrl-settings-list')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>ADD SETTING</button>
          </div>
          <div class="ctrl-label" style="margin-top:12px">Secrets <span class="info-tip-wrap" tabindex="0" data-tip="API anahtarları ve hassas bilgiler. Key adı sabit, value düzenlenebilir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
          <div id="ctrl-secrets-list" class="kv-list"></div>
          <div class="ctrl-actions" style="margin-top:6px">
            <button class="btn btn-ghost" onclick="addKvRow('ctrl-secrets-list')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>ADD SECRET</button>
          </div>
          <div class="ctrl-actions" style="margin-top:10px">
            <button class="btn btn-secondary" onclick="loadRuntimeConfig()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l4-4m-4 4l-4-4M4 21h16"/></svg>LOAD</button>
            <button class="btn btn-primary" onclick="saveRuntimeConfig()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>SAVE</button>
            <button class="btn btn-ghost" onclick="testNotification()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 17h5l-1.4-1.4a2 2 0 01-.6-1.4V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0"/></svg>TEST NOTIFY</button>
          </div>
        </div>
        <div class="ctrl-col">
          <div class="ctrl-label">Runtime Inspector <span class="info-tip-wrap" tabindex="0" data-tip="Agent state.db tabloları, son eventler ve lock içerikleri."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
          <div class="ctrl-actions" style="margin-bottom:8px">
            <button class="btn btn-ghost" onclick="openRuntimeInspector()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/></svg>OPEN INSPECTOR</button>
            <button class="btn btn-secondary" onclick="loadRuntimeInspector()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>REFRESH</button>
          </div>
          <div id="ctrl-runtime-inspector-inline" class="ctrl-pre" style="max-height:520px">No data</div>
        </div>
      </div>
    </div>
  </div>

  <!-- FOLDER PICKER MODAL -->
  <div class="folder-backdrop" id="folder-backdrop" onclick="closeFolderPicker()">
    <div class="folder-modal" onclick="event.stopPropagation()">
      <div class="folder-head">
        <div style="min-width:0">
          <div style="font-family:var(--font-head);font-weight:700;color:var(--primary)">FOLDER PICKER</div>
          <div class="folder-path" id="folder-current-path">/</div>
        </div>
        <div class="folder-toolbar">
          <button class="btn btn-primary" onclick="selectCurrentFolder()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>SELECT</button>
          <button class="btn btn-secondary" onclick="folderUp()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>UP</button>
          <button class="btn btn-secondary" onclick="closeFolderPicker()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE</button>
        </div>
      </div>
      <div class="folder-body">
        <div id="folder-list" class="folder-list"></div>
      </div>
    </div>
  </div>

  <!-- PROMPT EDITOR MODAL -->
  <div class="prompt-backdrop" id="prompt-backdrop" onclick="closePromptEditor()">
    <div class="prompt-modal" onclick="event.stopPropagation()">
      <div class="prompt-head">
        <div class="label-with-tip" style="font-family:var(--font-head);font-weight:700;color:var(--primary)">PROMPT EDITOR <span class="info-tip-wrap" tabindex="0" data-tip="Prompt dosyalarını, suggestion havuzunu ve AI iyileştirme akışını yönetir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
        <div class="ctrl-actions">
          <button class="btn btn-secondary" onclick="applyPromptEditor()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>APPLY</button>
          <button class="btn btn-primary" onclick="closePromptEditor()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE</button>
        </div>
      </div>
      <div class="prompt-grid">
        <div class="prompt-col">
          <div class="ctrl-label">Existing Prompt Files</div>
          <div class="prompt-help">Bir dosya seçtiğinde içerik editöre yüklenir.</div>
          <div id="prompt-library-list"></div>
        </div>
        <div class="prompt-col">
          <div class="ctrl-label">Editor <span class="info-tip-wrap" tabindex="0" data-tip="Prompt'larda {{KEY}} formatında kullanılan değişkenler, settings ve secrets değerleriyle otomatik değiştirilir."><img src="/assets/info-badge.svg" class="info-tip" alt=""/></span></div>
          <textarea id="prompt-editor-text" class="prompt-editor"></textarea>
        </div>
        <div class="prompt-col">
          <div class="ctrl-label">Suggestions</div>
          <div class="prompt-help">Suggestion seç, metni düzenle, kaydet veya AI ile iyileştir.</div>
          <select id="prompt-suggestion-select" class="prompt-suggest"></select>
          <div class="ctrl-actions" style="margin-top:8px">
            <button class="btn btn-secondary" onclick="newPromptSuggestion()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>NEW</button>
            <button class="btn btn-secondary" onclick="savePromptSuggestion()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>SAVE ITEM</button>
            <button class="btn btn-secondary" onclick="deletePromptSuggestion()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>DELETE ITEM</button>
          </div>
          <div class="ctrl-row" style="margin-top:8px">
            <div class="ctrl-label">Suggestion Name</div>
            <input id="prompt-suggestion-name" class="ctrl-input" placeholder="Suggestion name"/>
          </div>
          <div class="ctrl-row" style="margin-top:8px">
            <div class="ctrl-label">OpenRouter Model</div>
            <input id="prompt-or-model" class="ctrl-input" value="openrouter/auto"/>
            <div class="prompt-help">Örn: `openrouter/auto` veya belirli model.</div>
          </div>
          <div class="ctrl-row" style="margin-top:8px">
            <div class="ctrl-label">Improve Instruction</div>
            <textarea id="prompt-improve-instruction" class="ctrl-text" style="min-height:90px"></textarea>
            <div class="prompt-help">AI iyileştirme çağrısında system instruction olarak gönderilir.</div>
          </div>
          <div class="ctrl-actions" style="margin-top:8px">
            <button class="btn btn-ghost" onclick="insertSuggestion()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>INSERT</button>
            <button class="btn btn-ghost" onclick="replaceWithSuggestion()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>REPLACE</button>
            <button class="btn btn-primary" onclick="improvePromptWithAI()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 16l-4.9 2.2.9-5.5-4-3.9 5.5-.8L12 3z"/></svg>IMPROVE (AI)</button>
          </div>
          <textarea id="prompt-suggestion-preview" class="ctrl-text" style="margin-top:8px;min-height:280px;max-height:430px"></textarea>
        </div>
      </div>
    </div>
  </div>

  <!-- RUNTIME INSPECTOR MODAL -->
  <div class="ins-backdrop" id="ins-backdrop" onclick="closeRuntimeInspector()">
    <div class="ins-modal" onclick="event.stopPropagation()">
      <div class="ins-head">
        <div style="font-family:var(--font-head);font-weight:700;color:var(--primary)">RUNTIME INSPECTOR</div>
        <div class="ctrl-actions">
          <button class="btn btn-secondary" onclick="loadRuntimeInspector()">REFRESH</button>
          <button class="btn btn-primary" onclick="closeRuntimeInspector()">CLOSE</button>
        </div>
      </div>
      <div class="ins-body">
        <div id="runtime-inspector-pre" class="ins-grid"></div>
      </div>
    </div>
  </div>

  <div id="global-info-tooltip" class="global-info-tooltip" aria-hidden="true"></div>

  <script>
    /* ╔══════════════════════════════════════════════════╗
       ║      AGENT CONTROL MISSION v0.1                  ║
       ║   The Neon Terminal · Cyber-Bureaucrat Edition   ║
       ╚══════════════════════════════════════════════════╝ */

    let agentData = [];
    let activeFilter = 'all';
    const DESK_POSITIONS = [
      { left: '8%' }, { left: '40%' }, { left: '72%' }
    ];
    let folderPickerState = {
      open: false,
      target: null,
      path: '.',
    };
    const PANEL_LIMITS = { leftMin: 260, leftMax: 620, rightMin: 260, rightMax: 620 };
    let promptLibrary = [];
    let selectedPromptLibraryIdx = -1;
    const DEFAULT_IMPROVE_INSTRUCTION =
      "Improve the following system/developer prompt for autonomous coding agents. " +
      "Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. " +
      "Return only improved prompt text.";
    const DEFAULT_PROMPT_SUGGESTIONS = [
      { name: 'Dev - Strict Workflow', text: 'Follow mandatory git workflow and include concrete commands run. If structured output is needed, define it explicitly in the prompt.' },
      { name: 'Dev - Lint Fix', text: 'Fix only lint errors for the task scope. Avoid formatter noise. Run lint command and report result with exact command and exit code.' },
      { name: 'Dev - Bugfix Minimal', text: 'Apply minimal fix with smallest safe diff. Keep existing architecture/patterns. Add focused tests only where behavior changed.' },
      { name: 'Dev - Refactor Safe', text: 'Refactor for duplication reduction without behavior change. Preserve public contracts and add regression checks.' },
      { name: 'Reviewer - Code Review', text: 'Review by severity first. Report only concrete issues with file references and risk impact. If no issue, say explicitly.' },
      { name: 'QA - Regression Check', text: 'List test scenarios with preconditions, steps, expected result, and edge cases. Mark untestable areas explicitly.' },
      { name: 'PO - Technical Analysis', text: 'Produce technical impact analysis in Turkish: Yapılan Değişiklikler, Etkilenen Alanlar, Riskler & Regresyon, Test Senaryoları.' },
      { name: 'Git Blocker Handling', text: 'If git/permissions block mandatory workflow, return status=blocked with exact stderr and next actionable remediation.' },
      { name: 'Non-interactive CLI', text: 'Never request interactive confirmations. Operate non-interactive and return structured output deterministically.' },
      { name: 'PR Completion', text: 'Ensure commit message follows conventional format, push branch, create PR to feature, include PR link in final summary.' },
    ];
    let promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];

    // ── CLOCK ─────────────────────────────────────────
    function updateClock() {
      const now = new Date();
      const pad = v => String(v).padStart(2,'0');
      const timeStr = [now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds()].map(pad).join(':');
      const days = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
      const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      const dateStr = `${days[now.getUTCDay()]} · ${months[now.getUTCMonth()]} ${pad(now.getUTCDate())} · ${now.getUTCFullYear()}`;
      document.getElementById('clock-time').textContent = timeStr;
      document.getElementById('clock-date').textContent = dateStr;
      document.getElementById('footer-utc').textContent = timeStr;
    }
    setInterval(updateClock, 1000); updateClock();

    // ── PANEL LAYOUT (resize + collapse) ─────────────────────────
    function applySavedPanelLayout() {
      const lw = parseInt(localStorage.getItem('ac_left_w') || '', 10);
      const rw = parseInt(localStorage.getItem('ac_right_w') || '', 10);
      if (Number.isFinite(lw)) document.documentElement.style.setProperty('--left-panel-w', `${Math.max(PANEL_LIMITS.leftMin, Math.min(PANEL_LIMITS.leftMax, lw))}px`);
      if (Number.isFinite(rw)) document.documentElement.style.setProperty('--right-panel-w', `${Math.max(PANEL_LIMITS.rightMin, Math.min(PANEL_LIMITS.rightMax, rw))}px`);
      if (localStorage.getItem('ac_left_collapsed') === '1') document.body.classList.add('left-collapsed');
      if (localStorage.getItem('ac_right_collapsed') === '1') document.body.classList.add('right-collapsed');
    }
    function togglePanel(side) {
      const cls = side === 'left' ? 'left-collapsed' : 'right-collapsed';
      document.body.classList.toggle(cls);
      localStorage.setItem(side === 'left' ? 'ac_left_collapsed' : 'ac_right_collapsed', document.body.classList.contains(cls) ? '1' : '0');
    }
    function bindPanelResizers() {
      const left = document.getElementById('left-resizer');
      const right = document.getElementById('right-resizer');
      if (left) {
        left.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const onMove = (ev) => {
            const w = Math.max(PANEL_LIMITS.leftMin, Math.min(PANEL_LIMITS.leftMax, ev.clientX));
            document.documentElement.style.setProperty('--left-panel-w', `${w}px`);
            localStorage.setItem('ac_left_w', String(w));
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }
      if (right) {
        right.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const onMove = (ev) => {
            const w = Math.max(PANEL_LIMITS.rightMin, Math.min(PANEL_LIMITS.rightMax, window.innerWidth - ev.clientX));
            document.documentElement.style.setProperty('--right-panel-w', `${w}px`);
            localStorage.setItem('ac_right_w', String(w));
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }
    }
    applySavedPanelLayout();
    bindPanelResizers();

    function resetDashboard() {
      // reset filters
      activeFilter = 'all';
      document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
      const allBtn = document.querySelector('.filter-pill[data-filter="all"]');
      if (allBtn) allBtn.classList.add('active');
      const search = document.getElementById('log-search');
      if (search) search.value = '';

      // reset panel layout
      localStorage.removeItem('ac_left_w');
      localStorage.removeItem('ac_right_w');
      localStorage.removeItem('ac_left_collapsed');
      localStorage.removeItem('ac_right_collapsed');
      document.documentElement.style.setProperty('--left-panel-w', '360px');
      document.documentElement.style.setProperty('--right-panel-w', '360px');
      document.body.classList.remove('left-collapsed', 'right-collapsed');

      // refresh visuals
      applyLogFilter();
      renderAll();
      pollSysInfo();
    }

    // ── SSE — with state diff ─────────────────────────
    const sse = new EventSource('/api/stream');
    let _prevStates = {};
    sse.onmessage = e => {
      const next = JSON.parse(e.data);
      next.forEach(a => {
        const prev = _prevStates[a.id];
        if (prev) {
          if (!prev.active && a.active)                      sfx.taskStart();
          else if (prev.active && !a.active)                 sfx.taskDone();
          else if (prev.task_id !== a.task_id && a.task_id)  sfx.statusChange();
        }
        _prevStates[a.id] = { active: a.active, task_id: a.task_id };
      });
      agentData = next; renderAll();
    };
    let _pageVersion = 0;
    async function checkUiVersion() {
      try {
        const v = await fetch('/api/version', { cache: 'no-store' }).then(r => r.json());
        const next = Number(v.version || 0);
        if (!_pageVersion) {
          _pageVersion = next;
          return;
        }
        if (next && next !== _pageVersion) {
          location.reload();
        }
      } catch (e) {}
    }
    setInterval(checkUiVersion, 2500);
    checkUiVersion();
    const sfx = (() => {
      let ctx = null;
      function ac() {
        if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
        return ctx;
      }
      function tone(freq, type, start, duration, vol = 0.18, attack = 0.01, release = 0.12) {
        const c = ac();
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.connect(gain); gain.connect(c.destination);
        osc.type = type; osc.frequency.value = freq;
        const t = c.currentTime + start;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + attack);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration - release);
        osc.start(t); osc.stop(t + duration);
      }
      return {
        // Task STARTS — rising 3-note chime (D-F#-A)
        taskStart() {
          tone(293.66, 'sine', 0,    0.18, 0.14);
          tone(369.99, 'sine', 0.1,  0.18, 0.12);
          tone(440.00, 'sine', 0.2,  0.22, 0.10);
        },
        // Task DONE — descending resolution (G-E-C)
        taskDone() {
          tone(392.00, 'sine',     0,    0.2,  0.15);
          tone(329.63, 'sine',     0.12, 0.2,  0.12);
          tone(261.63, 'triangle', 0.24, 0.32, 0.10);
        },
        // Status CHANGE — soft blip
        statusChange() {
          tone(880, 'square', 0,    0.06, 0.06, 0.005, 0.04);
          tone(660, 'square', 0.08, 0.08, 0.04, 0.005, 0.06);
        },
      };
    })();

    // Returns DiceBear Bottts avatar with status ring + dot
    // glow: adds strong drop-shadow using agent color (for desk scene)
    function agentAvatar(a, size = 64, isActive = false, glow = false) {
      const seed = encodeURIComponent(a.id);
      const src  = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${seed}&backgroundColor=0a1520&radius=4&size=${size}`;
      const ringClass = isActive ? 'active' : 'idle';
      const dotClass  = isActive ? 'active' : '';
      const glowStyle = glow
        ? `filter:drop-shadow(0 0 14px ${a.color}) drop-shadow(0 0 28px ${a.color}55);`
        : '';
      return `<div class="avatar-wrap" style="color:${a.color};width:${size}px;height:${size}px;${glowStyle}">
  <img src="${src}" width="${size}" height="${size}" alt="${a.id}"
       style="background:#0a1520;border-radius:4px;display:block">
  <div class="avatar-ring ${ringClass}"></div>
  <div class="avatar-dot ${dotClass}"></div>
</div>`;
    }

    // ── RENDER ALL ─────────────────────────────────────────────────
    function renderAll() {
      renderDesks();
      renderCards();
      renderLog();
      const activeCount = agentData.filter(a => a.active).length;
      document.getElementById('agent-count').textContent = activeCount;
      updateFooterStats();
    }

    function updateFooterStats() {
      const active = agentData.filter(a => a.active).length;
      const working = agentData.filter(a => ['working', 'executing'].includes((a.status || '').toLowerCase())).length;
      const blocked = agentData.filter(a => (a.status || '').toLowerCase() === 'blocked').length;
      const events = agentData.reduce((acc, a) => acc + ((a.logs || []).length), 0);
      const health = blocked > 0 ? 'DEGRADED' : (working > 0 ? 'BUSY' : 'OPTIMAL');
      const healthEl = document.getElementById('footer-health');
      const activeEl = document.getElementById('footer-active');
      const workingEl = document.getElementById('footer-working');
      const blockedEl = document.getElementById('footer-blocked');
      const eventsEl = document.getElementById('footer-events');
      if (healthEl) healthEl.textContent = health;
      if (activeEl) activeEl.textContent = String(active);
      if (workingEl) workingEl.textContent = String(working);
      if (blockedEl) blockedEl.textContent = String(blocked);
      if (eventsEl) eventsEl.textContent = String(events);
    }

    // ── SVG AGENT PORTRAIT GENERATOR ────────────────
    // Returns an inline SVG robot face unique to each agent role
    function agentSVG(a, size = 64, isActive = false) {
      const c   = a.color;         // primary accent
      const dim = isActive ? 'ff' : '44'; // eye brightness hex
      const eyeGlow = isActive ? `filter:drop-shadow(0 0 3px ${c})` : '';
      const role = (a.role || '').toLowerCase();

      // ── Analyst face (round visor, data-bar forehead) ──
      if (role.includes('analyst') || role.includes('po') || a.id.toLowerCase().includes('analyst')) {
        return `<svg class="agent-portrait ${isActive?'active':''}" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" style="color:${c}">
  <!-- Head -->
  <rect x="10" y="8" width="44" height="40" rx="4" fill="#0a1520" stroke="${c}" stroke-width="1.5" opacity="0.9"/>
  <!-- Forehead data bars -->
  <rect x="14" y="12" width="6" height="3" fill="${c}" opacity="0.6"/>
  <rect x="22" y="12" width="10" height="3" fill="${c}" opacity="0.4"/>
  <rect x="34" y="12" width="4" height="3" fill="${c}" opacity="0.7"/>
  <rect x="40" y="12" width="8" height="3" fill="${c}" opacity="0.3"/>
  <!-- Visor panel -->
  <rect x="13" y="20" width="38" height="18" rx="2" fill="${c}" opacity="0.06" stroke="${c}" stroke-width="0.8" opacity="0.3"/>
  <!-- LED Eyes -->
  <ellipse class="port-eye" cx="23" cy="29" rx="5" ry="5" fill="${c}" opacity="${isActive?'0.9':'0.2'}" style="${eyeGlow}"/>
  <ellipse cx="23" cy="29" rx="2" ry="2" fill="#fff" opacity="${isActive?'0.6':'0.1'}"/>
  <ellipse class="port-eye" cx="41" cy="29" rx="5" ry="5" fill="${c}" opacity="${isActive?'0.9':'0.2'}" style="${eyeGlow}"/>
  <ellipse cx="41" cy="29" rx="2" ry="2" fill="#fff" opacity="${isActive?'0.6':'0.1'}"/>
  <!-- Speaker grill / mouth -->
  <rect x="18" y="41" width="28" height="2" rx="1" fill="${c}" opacity="0.3"/>
  <rect x="22" y="44" width="20" height="1.5" rx="0.75" fill="${c}" opacity="0.2"/>
  <!-- Ear ports -->
  <rect x="5" y="22" width="5" height="10" rx="1" fill="#0a1520" stroke="${c}" stroke-width="1" opacity="0.7"/>
  <rect x="54" y="22" width="5" height="10" rx="1" fill="#0a1520" stroke="${c}" stroke-width="1" opacity="0.7"/>
  <!-- Antenna -->
  <line x1="32" y1="8" x2="32" y2="2" stroke="${c}" stroke-width="1.5" opacity="0.6"/>
  <circle cx="32" cy="1.5" r="1.5" fill="${c}" opacity="${isActive?'1':'0.3'}" ${isActive?'style="animation:pulse-cyan 1s infinite"':''}/>
  <!-- Badge -->
  <rect x="26" y="48" width="12" height="5" rx="1" fill="${c}" opacity="0.15" stroke="${c}" stroke-width="0.5"/>
  <text x="32" y="52.5" text-anchor="middle" font-size="3" fill="${c}" opacity="0.8" font-family="monospace">PO</text>
</svg>`;
      }

      // ── Developer face (angular head, code brackets on visor) ──
      if (role.includes('dev') || a.id.toLowerCase().includes('developer')) {
        return `<svg class="agent-portrait ${isActive?'active':''}" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" style="color:${c}">
  <!-- Head (angular) -->
  <polygon points="12,10 52,10 56,16 56,44 52,50 12,50 8,44 8,16" fill="#081510" stroke="${c}" stroke-width="1.5"/>
  <!-- Circuit lines on head -->
  <line x1="12" y1="10" x2="18" y2="16" stroke="${c}" stroke-width="0.5" opacity="0.3"/>
  <line x1="52" y1="10" x2="46" y2="16" stroke="${c}" stroke-width="0.5" opacity="0.3"/>
  <line x1="18" y1="16" x2="46" y2="16" stroke="${c}" stroke-width="0.5" opacity="0.2"/>
  <!-- Code brackets visor -->
  <text x="14" y="32" font-size="10" fill="${c}" opacity="${isActive?'0.7':'0.2'}" font-family="monospace" font-weight="bold">&lt;</text>
  <text x="47" y="32" font-size="10" fill="${c}" opacity="${isActive?'0.7':'0.2'}" font-family="monospace" font-weight="bold">&gt;</text>
  <!-- Square LED eyes -->
  <rect class="port-eye" x="19" y="23" width="9" height="9" rx="1" fill="${c}" opacity="${isActive?'0.85':'0.2'}" style="${eyeGlow}"/>
  <rect x="21" y="25" width="5" height="5" rx="0.5" fill="#fff" opacity="${isActive?'0.5':'0.05'}"/>
  <rect class="port-eye" x="36" y="23" width="9" height="9" rx="1" fill="${c}" opacity="${isActive?'0.85':'0.2'}" style="${eyeGlow}"/>
  <rect x="38" y="25" width="5" height="5" rx="0.5" fill="#fff" opacity="${isActive?'0.5':'0.05'}"/>
  <!-- Keypad mouth -->
  <rect x="22" y="40" width="4" height="3" rx="0.5" fill="${c}" opacity="0.3"/>
  <rect x="28" y="40" width="4" height="3" rx="0.5" fill="${c}" opacity="0.5"/>
  <rect x="34" y="40" width="4" height="3" rx="0.5" fill="${c}" opacity="0.3"/>
  <rect x="40" y="40" width="4" height="3" rx="0.5" fill="${c}" opacity="0.2"/>
  <!-- Side vents -->
  <rect x="5" y="20" width="3" height="2" fill="${c}" opacity="0.4"/>
  <rect x="5" y="24" width="3" height="2" fill="${c}" opacity="0.3"/>
  <rect x="5" y="28" width="3" height="2" fill="${c}" opacity="0.4"/>
  <rect x="56" y="20" width="3" height="2" fill="${c}" opacity="0.4"/>
  <rect x="56" y="24" width="3" height="2" fill="${c}" opacity="0.3"/>
  <rect x="56" y="28" width="3" height="2" fill="${c}" opacity="0.4"/>
  <!-- Dev badge -->
  <rect x="24" y="46" width="16" height="5" rx="1" fill="${c}" opacity="0.1" stroke="${c}" stroke-width="0.5"/>
  <text x="32" y="50.5" text-anchor="middle" font-size="3" fill="${c}" opacity="0.8" font-family="monospace">DEV</text>
</svg>`;
      }

      // ── Generic agent face (rounded, one cycloptic eye) ──
      return `<svg class="agent-portrait ${isActive?'active':''}" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" style="color:${c}">
  <rect x="10" y="8" width="44" height="44" rx="8" fill="#0a1520" stroke="${c}" stroke-width="1.5"/>
  <circle class="port-eye" cx="32" cy="26" r="10" fill="${c}" opacity="${isActive?'0.8':'0.15'}" style="${eyeGlow}"/>
  <circle cx="32" cy="26" r="4" fill="#fff" opacity="${isActive?'0.5':'0.05'}"/>
  <circle cx="34" cy="24" r="1.5" fill="#fff" opacity="${isActive?'0.8':'0.1'}"/>
  <rect x="16" y="41" width="32" height="2" rx="1" fill="${c}" opacity="0.4"/>
  <rect x="22" y="45" width="20" height="1.5" rx="0.75" fill="${c}" opacity="0.25"/>
  <rect x="5" y="22" width="5" height="12" rx="2" fill="#0a1520" stroke="${c}" stroke-width="1"/>
  <rect x="54" y="22" width="5" height="12" rx="2" fill="#0a1520" stroke="${c}" stroke-width="1"/>
</svg>`;
    }

    function renderDesks() {
      const container = document.getElementById('desk-container');
      container.innerHTML = '';
      agentData.forEach((a, idx) => {
        const isActive = a.active;
        const rgb = hexToRgb(a.color);
        const el = document.createElement('div');
        el.className = 'desk-3d';
        el.style.animationDelay = `${idx * -1.7}s`;
        el.onclick = () => openDossier(a.id);

        const taskShort = (a.task || 'Awaiting directive').slice(0, 60);
        const taskIdHtml = a.task_id
          ? `<div class="tooltip-id"><span style="opacity:0.5">&gt;_</span> ${a.task_id}</div>`
          : '';

        const screenLines = isActive
          ? [`▶ ${a.id}`, `▸ WORKING`, a.task_id || 'SYS_OK']
          : [`■ ${a.id}`, `  STANDBY`, '-------'];

        el.innerHTML = `
          <!-- hover tooltip: what am I working on? -->
          <div class="desk-tooltip">
            <div class="tooltip-tag">${isActive ? '■ ACTIVE NODE' : '□ STANDBY'} · DESK ${idx+1}</div>
            <div class="tooltip-task">${taskShort}</div>
            ${taskIdHtml}
            <div class="tooltip-status">
              <div class="tooltip-dot" style="background:${isActive ? a.color : '#444'};box-shadow:${isActive ? '0 0 6px '+a.color : 'none'}"></div>
              <span class="tooltip-status-text" style="color:${isActive ? a.color : 'var(--on-surface-muted)'}">${a.status.toUpperCase()}</span>
              <span style="margin-left:auto;font-family:var(--font-mono);font-size:0.5rem;color:var(--on-surface-muted)">${a.history.length} tasks done</span>
            </div>
          </div>

          <!-- DiceBear Bottts avatar — neon glow matches sidebar color -->
          <div class="ws-agent-avatar"
               style="${isActive
                 ? 'background:rgba(0,0,0,0.25);padding:6px;border-radius:6px;box-shadow:0 0 22px '+a.color+'55, 0 0 6px '+a.color+'99, inset 0 0 12px rgba(0,0,0,0.4)'
                 : 'padding:6px'}">
            ${agentAvatar(a, 64, isActive)}
            <div class="ws-id" style="color:${isActive ? a.color : 'var(--on-surface-muted)'}">${a.id}</div>
          </div>

          <!-- workstation card -->
          <div class="workstation">
            <!-- Monitor -->
            <div class="ws-monitor-wrap">
              <div class="ws-monitor"
                   style="border-color:rgba(${rgb},${isActive?'0.5':'0.15'});box-shadow:${isActive?'0 0 18px rgba('+rgb+',0.25),inset 0 0 20px rgba('+rgb+',0.05)':'none'}">
                <div class="ws-monitor-screen" style="color:rgba(${rgb},${isActive?'0.9':'0.3'})">
                  ${screenLines.join('<br>')}
                </div>
              </div>
            </div>
            <div class="ws-monitor-stand"></div>
            <div class="ws-monitor-base"></div>

            <!-- Desk surface -->
            <div class="ws-desk-surface"
                 style="border-color:rgba(${rgb},0.2)${isActive?';box-shadow:0 4px 0 #060e17,0 0 15px rgba('+rgb+',0.06)':''}">
              <div class="ws-keyboard"></div>
              <div class="ws-mug"></div>
            </div>
            <div class="ws-desk-ledge"></div>
          </div>
        `;
        container.appendChild(el);
      });
    }

    function hexToRgb(hex) {
      const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
      return `${r},${g},${b}`;
    }

    // ── AGENT CARDS (icon-status, no bars) ────────────
    function renderCards() {
      const list = document.getElementById('agents-list');
      list.innerHTML = '';
      agentData.forEach((a, idx) => {
        const card = document.createElement('div');
        card.className = 'agent-card';
        card.onclick = () => openDossier(a.id);

        let badgeHtml = '';
        if (!a.active) badgeHtml = '<span class="badge badge-offline">OFFLINE</span>';
        else if (a.status === 'Working') badgeHtml = '<span class="badge badge-working">WORKING</span>';
        else badgeHtml = '<span class="badge badge-idle">STANDBY</span>';

        const netIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.14 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" stroke-linecap="round"/></svg>`;
        const taskIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" stroke-linecap="round"/></svg>`;
        const lockIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="0"/><path d="M7 11V7a5 5 0 0110 0v4" stroke-linecap="round"/></svg>`;

        card.innerHTML = `
          <div class="desk-badge">D${idx + 1}</div>
          <div class="card-inner">
             <div class="card-top">
              ${agentAvatar(a, 42, a.active)}
              <div class="card-info">
                <div class="card-name">${a.id}</div>
                <div class="card-role">${a.role}</div>
                <div class="card-badges">${badgeHtml}</div>
              </div>
            </div>
            <div class="card-task">
              <span class="card-arrow">▹</span><span>${a.task}</span>
            </div>
            ${a.active && a.task_id ? `<div class="card-file"><span class="card-file-prompt">&gt;_</span>${a.task_id}</div>` : ''}
            <div class="card-icon-row">
              <div class="icon-stat ${a.active ? 'active' : ''}">${netIcon} ${a.active ? 'ACTIVE' : 'OFFLINE'}</div>
              <div class="icon-stat ${a.history.length ? 'green' : ''}">${taskIcon} ${a.history.length} done</div>
              <div class="icon-stat ${a.active ? 'gold' : ''}">${lockIcon} ${a.active ? 'LOCK_OK' : 'UNSECURED'}</div>
            </div>
            <div class="card-meta-row">
                <span>ROOM: ${a.room.toUpperCase()}</span>
                <span>CMD: ${a.status.toUpperCase()}</span>
            </div>
          </div>
        `;
        list.appendChild(card);
      });
    }

    // ── EVENT LOG with FILTERS ─────────────────────────
    let allLogRows = [];

    function normalizeLogLine(raw) {
      const m = (raw || '').trim();
      if (!m) return null;
      const low = m.toLowerCase();
      // Drop noisy heartbeat lines from UI stream.
      if (low === '[cycle_start] -' || low === '[idle] -') return null;
      return m;
    }

    function classifyLog(m) {
      const low = m.toLowerCase();
      if (
        low.includes('[task_start]') ||
        low.includes('processing ') ||
        low.includes('command started for')
      ) return { tagClass: 'pre', tagText: '[TASK START]' };
      if (
        low.includes('[task_done]') ||
        low.includes(' status=completed') ||
        low.includes(' status=success') ||
        low.includes('completed with status=completed') ||
        low.includes('completed with status=success')
      ) return { tagClass: 'post', tagText: '[TASK DONE]' };
      if (
        low.includes('[task_blocked]') ||
        low.includes(' status=blocked') ||
        low.includes(' blocked:')
      ) return { tagClass: 'post', tagText: '[TASK BLOCKED]' };
      if (
        low.includes('[task_failed]') ||
        low.includes(' status=failed') ||
        low.includes('error')
      ) return { tagClass: 'post', tagText: '[TASK ERROR]' };
      if (low.includes('spawn') || low.includes('subagent')) return { tagClass: 'sub', tagText: '[SUBAGENT]' };
      return { tagClass: 'agent', tagText: '[AGENT LOG]' };
    }

    function renderLog() {
      const body = document.getElementById('log-body');
      const seen = new Set();
      const rows = [];
      for (const a of agentData) {
        const entries = (a.logs || []).slice(-25);
        for (const raw of entries) {
          const n = normalizeLogLine(raw);
          if (!n) continue;
          const key = `${a.id}::${n}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const cls = classifyLog(n);
          rows.push({
            m: n.slice(0, 160),
            id: a.id,
            color: a.color,
            tagClass: cls.tagClass,
            tagText: cls.tagText
          });
        }
      }
      const limited = rows.slice(-120);
      allLogRows = limited;
      body.innerHTML = limited.map((r, i) => {
        const ts = new Date().toTimeString().slice(0,8);
        return `<div class="log-row" data-tag="${r.tagClass}" data-msg="${r.m.toLowerCase()}" data-id="${r.id.toLowerCase()}">
          <span class="log-ts">${ts}</span>
          <span class="log-tag ${r.tagClass}">${r.tagText}</span>
          <span class="log-agent">@${r.id}...</span>
          <span class="log-msg">${r.m}</span>
        </div>`;
      }).join('');
      document.getElementById('log-count').textContent = `${limited.length} events`;
      applyLogFilter();
      body.scrollTop = body.scrollHeight;
    }

    function setFilter(f, btn) {
      activeFilter = f;
      document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      applyLogFilter();
    }

    function applyLogFilter() {
      const search = (document.getElementById('log-search').value || '').toLowerCase();
      document.querySelectorAll('.log-row').forEach(row => {
        const tag = row.dataset.tag;
        const msg = (row.dataset.msg || '') + ' ' + (row.dataset.id || '');
        const matchFilter = activeFilter === 'all' || tag === activeFilter;
        const matchSearch = !search || msg.includes(search);
        row.classList.toggle('hidden', !(matchFilter && matchSearch));
      });
    }

    // ── SYSINFO POLLER ─────────────────────────────────
    async function pollSysInfo() {
      try {
        const res = await fetch('/api/sysinfo');
        const info = await res.json();
        // CPU / RAM bars
        document.getElementById('sys-cpu').textContent = info.cpu_pct.toFixed(1) + '%';
        document.getElementById('sys-ram').textContent = info.ram_pct.toFixed(1) + '%';
        document.getElementById('sys-cpu-bar').style.width = Math.min(99, info.cpu_pct) + '%';
        document.getElementById('sys-ram-bar').style.width = Math.min(99, info.ram_pct) + '%';

        // OpenCode indicator
        const oc = document.getElementById('oc-indicator');
        oc.style.background = info.opencode_active ? 'var(--emerald)' : 'var(--on-surface-muted)';
        oc.style.boxShadow = info.opencode_active ? '0 0 8px var(--emerald)' : 'none';

        // Process list
        const pl = document.getElementById('proc-list');
        if (!info.processes || info.processes.length === 0) {
          pl.innerHTML = '<div class="no-proc">No active processes found</div>';
        } else {
          pl.innerHTML = info.processes.map(p => {
            const isOC = p.cmd.toLowerCase().includes('opencode') || p.cmd.toLowerCase().includes('codex');
            const isSupv = p.cmd.toLowerCase().includes('supervisor') || p.cmd.toLowerCase().includes('office.py') || p.cmd.toLowerCase().includes('main.py');
            const icon = isOC ? '🤖' : isSupv ? '🔧' : '⚙️';
            const bClass = p.cpu > 5 ? 'active' : 'idle';
            const bLabel = p.cpu > 5 ? 'ACTIVE' : 'IDLE';
            return `<div class="proc-item">
              <span class="proc-icon">${icon}</span>
              <div class="proc-info">
                <div class="proc-name">${p.cmd}</div>
                <div class="proc-cpu">PID:${p.pid} · CPU:${p.cpu}% · MEM:${p.mem}%</div>
              </div>
              <span class="proc-badge ${bClass}">${bLabel}</span>
            </div>`;
          }).join('');
        }

        // Native Services update
        const nsList = document.getElementById('native-services');
        if (info.native_services && info.native_services.length > 0) {
          nsList.innerHTML = info.native_services.map(s => {
            const isActive = s.pid !== '-';
            return `
              <div class="proc-item">
                <div class="proc-badge ${isActive ? 'active' : 'idle'}">${isActive ? 'RUNNING' : 'STOPPED'}</div>
                <div class="proc-info">
                  <div class="proc-name">${s.name}</div>
                  <div class="proc-cpu">${isActive ? 'PID: ' + s.pid : 'Exit Code: ' + s.status}</div>
                </div>
              </div>
            `;
          }).join('');
        } else {
          nsList.innerHTML = '<div class="no-proc">No Agent Control services found.</div>';
        }
      } catch(e) {}
    }
    pollSysInfo();
    setInterval(pollSysInfo, 5000);

    // ── DOSSIER MODAL ─────────────────────────────────
    function openDossier(id) {
      const a = agentData.find(x => x.id === id); if (!a) return;
      document.getElementById('d-emoji').innerHTML = agentAvatar(a, 80, a.active);
      const taskHeader = a.task_id ? ` · ${a.task_id}` : '';
      document.getElementById('d-name').textContent = `${a.id}${taskHeader}`;
      document.getElementById('d-uid').textContent = 'IDENT_UID: ' + id.replace('-','') + '-SYS-V6';
      const statusCls = a.active ? 'badge badge-working' : 'badge badge-offline';
      document.getElementById('d-status-badge').innerHTML = `<span class="${statusCls}">${a.status}</span>`;
      const taskSubtitle = a.task_id ? `${a.task_id} · ${a.task || ''}` : (a.task || 'Awaiting next directive');
      document.getElementById('d-uid').textContent = `${document.getElementById('d-uid').textContent} · ${taskSubtitle.slice(0, 120)}`;
      document.getElementById('d-stats').innerHTML = `
        <div class="stat-box"><div class="stat-box-bg">✓</div><div class="stat-label">Tasks Completed</div><div class="stat-value">${a.history.length}</div></div>
        <div class="stat-box"><div class="stat-box-bg">◎</div><div class="stat-label">Current Status</div><div class="stat-value cyan">${a.status.toUpperCase()}</div></div>
        <div class="stat-box"><div class="stat-box-bg">⚡</div><div class="stat-label">Node State</div><div class="stat-value ${a.active?'cyan':'gold'}">${a.active?'ACTIVE':'HALTED'}</div></div>
      `;
      const items = [...a.history, ...(a.task_id ? [a.task_id] : [])];
      document.getElementById('d-timeline').innerHTML = items.length
        ? items.map(h => {
            const isActive = h === a.task_id;
            return `<div class="tl-item" onclick="openTask('${h}')">
              <div class="tl-dot ${isActive?'gold':''}"></div>
              <div class="tl-card">
                <div class="tl-id">${h}</div>
                <div class="tl-status"><span class="tl-dot-inline" style="background:${isActive?'var(--secondary)':'var(--primary)'}"></span>${isActive?'IN PROGRESS':'COMPLETED'}</div>
              </div>
            </div>`;
          }).join('')
        : '<div style="font-size:0.7rem;color:var(--on-surface-muted);font-family:var(--font-mono)">NO_HISTORY_LOGGED</div>';
      const term = document.getElementById('d-terminal');
      term.innerHTML = a.logs.map(l => {
        let col = 'var(--on-surface-muted)'; let label = 'LOG';
        if (l.toLowerCase().includes('error')||l.toLowerCase().includes('fail')) { col='var(--error)'; label='WARN'; }
        else if (l.toLowerCase().includes('processing')||l.toLowerCase().includes('task')) { col='var(--secondary)'; label='TASK'; }
        else if (l.toLowerCase().includes('complet')||l.toLowerCase().includes('success')) { col='var(--emerald)'; label='OK'; }
        return `<div style="display:flex;gap:10px;margin-bottom:3px"><span style="color:rgba(129,236,255,0.25)">[${new Date().toTimeString().slice(0,8)}]</span><span style="color:${col};font-weight:700;min-width:30px">${label}:</span><span style="color:var(--on-surface-muted)">${l.slice(0,90)}</span></div>`;
      }).join('') + '<div style="padding-top:6px"><span style="color:var(--primary)" class="blink">_</span></div>';
      term.scrollTop = term.scrollHeight;
      document.getElementById('d-footer').innerHTML = `
        <button class="btn btn-ghost" onclick="closeDossier()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE DOSSIER</button>
        <button class="btn btn-primary" onclick="editAgentFromDossier('${a.id}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 113 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>EDIT AGENT</button>
        <button class="btn btn-secondary" onclick="agentAction('${a.id}','run_once')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg>RUN ONCE</button>
        <button class="btn btn-secondary" onclick="agentAction('${a.id}','clear_cooldown','${a.task_id || ''}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>CLEAR COOLDOWN</button>
        <button class="btn btn-secondary" onclick="agentAction('${a.id}','stop')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12"/></svg>HALT NODE</button>
        <button class="btn btn-secondary" onclick="clearAgentRuntime('${a.id}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/><path d="M10 10v6M14 10v6"/></svg>CLEAR RUNTIME</button>
        <button class="btn btn-secondary" onclick="agentAction('${a.id}','install')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l4-4m-4 4l-4-4M4 21h16"/></svg>INSTALL</button>
        <button class="btn btn-secondary" onclick="agentAction('${a.id}','uninstall')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>UNINSTALL</button>
        <button class="btn btn-primary" onclick="agentAction('${a.id}','restart')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>REBOOT AGENT</button>
      `;
      document.getElementById('dossier-backdrop').classList.add('open');
    }
    function closeDossier() { document.getElementById('dossier-backdrop').classList.remove('open'); }

    function clearAgentRuntime(agentId) {
      const ok = confirm(`Clear runtime files under data/agents/${agentId}? This removes state DB, logs, locks, and task cache for that agent.`);
      if (!ok) return;
      agentAction(agentId, 'clear_agent_runtime');
    }
    async function editAgentFromDossier(id) {
      closeDossier();
      document.getElementById('ctrl-backdrop').classList.add('open');
      await loadCtrlAgents();
      await loadRuntimeConfig();
      await selectAgent(id);
    }

    // ── TASK MODAL ────────────────────────────────────
    async function openTask(id) {
      document.getElementById('task-backdrop').classList.add('open');
      document.getElementById('t-id').textContent = id;
      document.getElementById('t-body').innerHTML = '<div style="color:var(--on-surface-muted);font-family:var(--font-mono)">FETCHING_LINEAR_NODE...<span class="blink">_</span></div>';
      document.getElementById('t-linear-link').href = `https://linear.app/fonyx/issue/${id}`;
      const res = await fetch('/api/issue/' + id);
      const t = await res.json();
      if (t.error) {
        document.getElementById('t-body').innerHTML = `<div style="color:var(--error);font-family:var(--font-mono)">ERROR_CODE: ${t.error}<br><br>ISSUE_ID: ${id}</div>`;
        return;
      }
      document.getElementById('t-body').innerHTML = `<div class="task-title">${t.title}</div><div class="task-desc">${marked.parse(t.description||'_No description._')}</div>`;
    }
    function closeTask() { document.getElementById('task-backdrop').classList.remove('open'); }

    async function agentAction(id, action, taskId = '') {
      console.log(`Triggering ${action} for ${id}...`);
      const btn = event.target;
      const originalText = btn.textContent;
      btn.textContent = '...';
      btn.disabled = true;
      try {
        const payload = taskId ? { action, task_id: taskId } : { action };
        const res = await fetch(`/api/agent/${id}/action`, { method:'POST', body:JSON.stringify(payload) });
        const data = await res.json();
        if (data.ok) {
           btn.textContent = 'DONE';
           setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 1000);
        } else {
           btn.textContent = 'ERR';
           console.error(data.error);
           setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 2000);
        }
      } catch (e) {
        btn.textContent = 'FAIL';
        setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 2000);
      }
    }

    // ── YOUTUBE MUSIC PLAYER ──────────────────────────
    // Single lofi radio stream
    const YT_VIDEO_ID = 'jfKfPfyJRdk'; // lofi hip hop radio – relax/study
    let ytPlayer   = null;
    let ytPlaying  = false;
    let ytProgressTimer = null;

    function onYouTubeIframeAPIReady() {
      ytPlayer = new YT.Player('yt-iframe', {
        width: '1', height: '1',
        videoId: YT_VIDEO_ID,
        playerVars: { autoplay:0, controls:0, disablekb:1, fs:0, iv_load_policy:3, modestbranding:1, rel:0 },
        events: {
          onReady: (e) => { e.target.setVolume(40); },
          onStateChange: (e) => {
            const playing = e.data === YT.PlayerState.PLAYING;
            ytPlaying = playing;
            document.getElementById('btn-play').textContent = playing ? '⏸' : '▶';
            document.getElementById('music-dot').classList.toggle('paused', !playing);
            if (playing) { updateTrackName(); startProgressTimer(); }
          }
        }
      });
    }

    function toggleMusic() {
      const panel = document.getElementById('music-panel');
      const chevron = document.getElementById('music-chevron');
      panel.classList.toggle('open');
      if (chevron) chevron.textContent = panel.classList.contains('open') ? '▼' : '▲';
    }

    function ytToggle() {
      if (!ytPlayer) {
        // Try to re-initialize if API is ready
        if (typeof YT !== 'undefined' && YT.Player) {
          onYouTubeIframeAPIReady();
          setTimeout(() => { if (ytPlayer) ytPlayer.playVideo(); }, 1000);
        }
        // Also open the panel
        const panel = document.getElementById('music-panel');
        if (panel && !panel.classList.contains('open')) {
          panel.classList.add('open');
          document.getElementById('music-chevron').textContent = '▼';
        }
        return;
      }
      ytPlaying ? ytPlayer.pauseVideo() : ytPlayer.playVideo();
    }

    function ytVolume(v) {
      if (ytPlayer) ytPlayer.setVolume(parseInt(v));
      document.getElementById('music-vol-label').textContent = v;
    }

    function updateTrackName() {
      try {
        const d = ytPlayer.getVideoData();
        if (d && d.title) {
          document.getElementById('music-track-name').textContent = d.title;
          const short = d.title.length > 24 ? d.title.slice(0, 24) + '…' : d.title;
          document.getElementById('music-toggle-label').textContent = short;
        }
      } catch(e) {}
    }

    function startProgressTimer() {
      clearInterval(ytProgressTimer);
      ytProgressTimer = setInterval(() => {
        try {
          const cur = ytPlayer.getCurrentTime(), dur = ytPlayer.getDuration();
          if (dur > 0) document.getElementById('music-progress-fill').style.width = (cur/dur*100)+'%';
        } catch(e) {}
      }, 1000);
    }

    // ── AGENT CONTROL UI ─────────────────────────────
    let ctrlAgents = [];
    let selectedAgentId = null;
    const DEFAULT_WORKING_DIR_OPTIONS = ['.', 'agent-ctrl', 'engine', 'reference'];
    const DEFAULT_RUNTIME_SETTINGS = {
      TARGET_REPO_DIR: '.',
      AGENT_CTRL_GITHUB_REPO: '',
      AGENT_SKIP_PERMISSIONS: 'true',
    };
    const DEFAULT_RUNTIME_SECRETS = {
      LINEAR_API_KEY: '',
      GITHUB_TOKEN: '',
      ANTHROPIC_API_KEY: '',
    };

    function ensureOption(select, value, label = value) {
      const existing = Array.from(select.options).some(o => o.value === value);
      if (!existing) {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = label;
        select.appendChild(opt);
      }
    }

    function initWorkingDirOptions(selected = '') {
      const select = document.getElementById('c-working-dir');
      select.innerHTML = '';
      const options = Array.from(new Set([...DEFAULT_WORKING_DIR_OPTIONS, selected].filter(Boolean)));
      options.forEach(opt => {
        const el = document.createElement('option');
        el.value = opt;
        el.textContent = opt;
        select.appendChild(el);
      });
      select.value = selected || '.';
    }

    function addKvRow(containerId, key = '', value = '', lockedKey = false) {
      const root = document.getElementById(containerId);
      const row = document.createElement('div');
      row.className = 'kv-row';
      row.dataset.locked = lockedKey ? '1' : '0';
      row.innerHTML = `
        <input class="ctrl-input kv-key ${lockedKey ? 'kv-key-locked' : ''}" placeholder="KEY"/>
        <input class="ctrl-input kv-value" placeholder="VALUE" value="${String(value).replace(/"/g, '&quot;')}"/>
        <button class="btn btn-secondary kv-del" type="button">${lockedKey ? 'LOCK' : 'DEL'}</button>
      `;
      const keyInput = row.querySelector('.kv-key');
      keyInput.value = key || '';
      keyInput.readOnly = !!lockedKey;
      const delBtn = row.querySelector('.kv-del');
      delBtn.disabled = !!lockedKey;
      delBtn.onclick = () => row.remove();
      root.appendChild(row);
    }

    function setKvRows(containerId, values = {}, defaults = {}) {
      const root = document.getElementById(containerId);
      root.innerHTML = '';
      const defaultsObj = defaults || {};
      const valuesObj = values || {};
      // 1) Always render default keys as locked (name immutable)
      Object.keys(defaultsObj)
        .sort((a, b) => a.localeCompare(b))
        .forEach(k => addKvRow(containerId, k, valuesObj[k] ?? defaultsObj[k] ?? '', true));
      // 2) Render custom keys as editable rows
      Object.keys(valuesObj)
        .filter(k => !(k in defaultsObj))
        .sort((a, b) => a.localeCompare(b))
        .forEach(k => addKvRow(containerId, k, valuesObj[k] ?? '', false));
    }

    function kvRowsToObj(containerId) {
      const out = {};
      const rows = document.querySelectorAll(`#${containerId} .kv-row`);
      for (const row of rows) {
        const key = (row.querySelector('.kv-key')?.value || '').trim();
        const value = row.querySelector('.kv-value').value;
        if (!key) continue;
        out[key] = value;
      }
      return out;
    }

    let activeInfoTipAnchor = null;
    let activeInfoTipRaf = 0;
    function hideInfoTooltip() {
      activeInfoTipAnchor = null;
      const tooltip = document.getElementById('global-info-tooltip');
      if (!tooltip) return;
      tooltip.classList.remove('show');
      tooltip.setAttribute('aria-hidden', 'true');
    }
    function positionInfoTooltip(anchor) {
      const tooltip = document.getElementById('global-info-tooltip');
      if (!tooltip || !anchor) return;
      const tip = (anchor.dataset.tip || '').trim();
      if (!tip) {
        hideInfoTooltip();
        return;
      }
      tooltip.textContent = tip;
      tooltip.style.display = 'block';
      tooltip.classList.add('show');
      tooltip.setAttribute('aria-hidden', 'false');
      tooltip.dataset.placement = 'top';
      const anchorRect = anchor.getBoundingClientRect();
      const pad = 12;
      const gap = 10;
      const tipRect = tooltip.getBoundingClientRect();
      let left = anchorRect.left + (anchorRect.width / 2) - (tipRect.width / 2);
      left = Math.max(pad, Math.min(left, window.innerWidth - tipRect.width - pad));
      let top = anchorRect.top - tipRect.height - gap;
      let placement = 'top';
      if (top < pad) {
        top = anchorRect.bottom + gap;
        placement = 'bottom';
      }
      top = Math.max(pad, Math.min(top, window.innerHeight - tipRect.height - pad));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      tooltip.dataset.placement = placement;
    }
    function showInfoTooltip(anchor) {
      activeInfoTipAnchor = anchor;
      const tooltip = document.getElementById('global-info-tooltip');
      if (!tooltip) return;
      tooltip.style.display = 'block';
      if (activeInfoTipRaf) cancelAnimationFrame(activeInfoTipRaf);
      activeInfoTipRaf = requestAnimationFrame(() => {
        if (activeInfoTipAnchor !== anchor) return;
        positionInfoTooltip(anchor);
      });
    }
    function bindInfoTooltips() {
      document.querySelectorAll('.info-tip-wrap').forEach((el) => {
        if (el.dataset.boundInfoTip === '1') return;
        el.dataset.boundInfoTip = '1';
        el.addEventListener('mouseenter', () => showInfoTooltip(el));
        el.addEventListener('focus', () => showInfoTooltip(el));
        el.addEventListener('mouseleave', hideInfoTooltip);
        el.addEventListener('blur', hideInfoTooltip);
        el.addEventListener('click', () => showInfoTooltip(el));
      });
      if (!window.__infoTipScrollBound) {
        window.__infoTipScrollBound = true;
        window.addEventListener('scroll', () => {
          if (activeInfoTipAnchor) positionInfoTooltip(activeInfoTipAnchor);
        }, { passive: true });
        window.addEventListener('resize', () => {
          if (activeInfoTipAnchor) positionInfoTooltip(activeInfoTipAnchor);
        });
        document.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') hideInfoTooltip();
        });
        document.addEventListener('click', (event) => {
          if (!event.target.closest('.info-tip-wrap')) hideInfoTooltip();
        });
      }
    }

    function openCtrl() {
      document.getElementById('ctrl-backdrop').classList.add('open');
      loadCtrlAgents();
      loadRuntimeConfig();
    }
    function closeCtrl() { document.getElementById('ctrl-backdrop').classList.remove('open'); }
    function openConfigModal() {
      document.getElementById('cfg-backdrop').classList.add('open');
      loadRuntimeConfig();
      loadRuntimeInspector(true);
    }
    function closeConfigModal() {
      document.getElementById('cfg-backdrop').classList.remove('open');
    }
    let currentEditorTarget = 'prompt';
    function openPromptEditor(target = 'prompt') {
      currentEditorTarget = target;
      const targetId = (target === 'docs') ? 'c-docs' : 'c-prompt';
      const src = document.getElementById(targetId).value || '';
      document.getElementById('prompt-editor-text').value = src;
      const improveInput = document.getElementById('prompt-improve-instruction');
      if (improveInput) {
        improveInput.value = localStorage.getItem('ac_prompt_improve_instruction') || DEFAULT_IMPROVE_INSTRUCTION;
      }
      initPromptSuggestions();
      loadPromptLibrary();
      loadPromptSuggestions();
      document.getElementById('prompt-backdrop').classList.add('open');
    }
    function closePromptEditor() {
      document.getElementById('prompt-backdrop').classList.remove('open');
    }
    function openRuntimeInspector() {
      document.getElementById('ins-backdrop').classList.add('open');
      loadRuntimeInspector();
    }
    function closeRuntimeInspector() {
      document.getElementById('ins-backdrop').classList.remove('open');
    }
    function applyPromptEditor() {
      const txt = document.getElementById('prompt-editor-text').value || '';
      const targetId = (currentEditorTarget === 'docs') ? 'c-docs' : 'c-prompt';
      document.getElementById(targetId).value = txt;
      closePromptEditor();
    }
    function initPromptSuggestions() {
      const sel = document.getElementById('prompt-suggestion-select');
      if (!sel) return;
      sel.innerHTML = promptSuggestions.map((s, i) => `<option value="${i}">${s.name}</option>`).join('');
      sel.onchange = updateSuggestionPreview;
      updateSuggestionPreview();
    }
    function updateSuggestionPreview() {
      const sel = document.getElementById('prompt-suggestion-select');
      const idx = parseInt(sel.value || '0', 10);
      const item = promptSuggestions[idx] || promptSuggestions[0];
      document.getElementById('prompt-suggestion-preview').value = item ? item.text : '';
      const nameInput = document.getElementById('prompt-suggestion-name');
      if (nameInput && item) nameInput.value = item.name || '';
    }
    function insertSuggestion() {
      const sel = document.getElementById('prompt-suggestion-select');
      const idx = parseInt(sel.value || '0', 10);
      const item = promptSuggestions[idx];
      if (!item) return;
      const el = document.getElementById('prompt-editor-text');
      const cur = el.value || '';
      el.value = cur ? `${cur}\n\n${item.text}` : item.text;
    }
    function replaceWithSuggestion() {
      const sel = document.getElementById('prompt-suggestion-select');
      const idx = parseInt(sel.value || '0', 10);
      const item = promptSuggestions[idx];
      if (!item) return;
      document.getElementById('prompt-editor-text').value = item.text;
    }
    async function loadPromptSuggestions() {
      const settings = await fetch('/api/settings').then(r => r.json()).catch(() => ({ items: {} }));
      const raw = (settings.items || {}).PROMPT_SUGGESTIONS_JSON || '';
      if (!raw) {
        promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
      } else {
        try {
          const parsed = JSON.parse(raw);
          promptSuggestions = Array.isArray(parsed) && parsed.length ? parsed : [...DEFAULT_PROMPT_SUGGESTIONS];
        } catch (_) {
          promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
        }
      }
      initPromptSuggestions();
    }
    async function persistPromptSuggestions() {
      await fetch('/api/settings', {
        method:'POST',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({items:{PROMPT_SUGGESTIONS_JSON: JSON.stringify(promptSuggestions)}})
      });
    }
    function newPromptSuggestion() {
      promptSuggestions.push({ name: `Suggestion ${promptSuggestions.length + 1}`, text: '' });
      initPromptSuggestions();
      const sel = document.getElementById('prompt-suggestion-select');
      sel.value = String(promptSuggestions.length - 1);
      updateSuggestionPreview();
    }
    async function savePromptSuggestion() {
      const sel = document.getElementById('prompt-suggestion-select');
      const idx = parseInt(sel.value || '0', 10);
      const name = (document.getElementById('prompt-suggestion-name').value || '').trim() || `Suggestion ${idx + 1}`;
      const text = document.getElementById('prompt-suggestion-preview').value || '';
      if (!promptSuggestions[idx]) promptSuggestions[idx] = { name, text };
      promptSuggestions[idx].name = name;
      promptSuggestions[idx].text = text;
      await persistPromptSuggestions();
      initPromptSuggestions();
      sel.value = String(idx);
      updateSuggestionPreview();
    }
    async function deletePromptSuggestion() {
      if (promptSuggestions.length <= 1) return;
      const sel = document.getElementById('prompt-suggestion-select');
      const idx = parseInt(sel.value || '0', 10);
      promptSuggestions.splice(idx, 1);
      await persistPromptSuggestions();
      initPromptSuggestions();
    }
    let improvingPrompt = false;
    async function improvePromptWithAI() {
      if (improvingPrompt) return;
      const promptText = (document.getElementById('prompt-editor-text').value || '').trim();
      if (!promptText) return;
      const model = (document.getElementById('prompt-or-model').value || 'openrouter/auto').trim();
      const improveInstruction = (document.getElementById('prompt-improve-instruction').value || '').trim() || DEFAULT_IMPROVE_INSTRUCTION;
      localStorage.setItem('ac_prompt_improve_instruction', improveInstruction);
      const status = document.getElementById('ctrl-status');
      const btn = event?.target;
      improvingPrompt = true;
      if (btn) {
        btn.disabled = true;
        btn.dataset.prevText = btn.textContent;
        btn.textContent = 'IMPROVING...';
      }
      status.textContent = 'Improving prompt via OpenRouter...';
      try {
        const res = await fetch('/api/prompt/improve', {
          method:'POST',
          headers:{'content-type':'application/json'},
          body: JSON.stringify({ prompt: promptText, model, improve_instruction: improveInstruction })
        });
        const data = await res.json();
        if (data.error) {
          status.textContent = 'Prompt improve error: ' + data.error;
          return;
        }
        const improved = data.improved_prompt || '';
        if (!improved) {
          status.textContent = 'Prompt improve returned empty content';
          return;
        }
        document.getElementById('prompt-editor-text').value = improved;
        document.getElementById('prompt-suggestion-preview').value = improved;
        const sel = document.getElementById('prompt-suggestion-select');
        const idx = parseInt(sel.value || '0', 10);
        const baseName = (document.getElementById('prompt-suggestion-name').value || promptSuggestions[idx]?.name || 'Improved').trim();
        const name = baseName.includes('Improved') ? baseName : `${baseName} (Improved)`;
        if (!promptSuggestions[idx]) promptSuggestions[idx] = { name, text: improved };
        promptSuggestions[idx].name = name;
        promptSuggestions[idx].text = improved;
        await persistPromptSuggestions();
        initPromptSuggestions();
        sel.value = String(Math.max(0, idx));
        updateSuggestionPreview();
        status.textContent = 'Prompt improved and saved';
      } finally {
        improvingPrompt = false;
        if (btn) {
          btn.disabled = false;
          btn.textContent = btn.dataset.prevText || 'IMPROVE (AI)';
        }
      }
    }
    async function loadPromptLibrary() {
      const list = document.getElementById('prompt-library-list');
      if (!list) return;
      const data = await fetch('/api/prompts').then(r => r.json()).catch(() => ({ items: [] }));
      promptLibrary = data.items || [];
      if (!promptLibrary.length) {
        list.innerHTML = '<div class="ctrl-mini">No prompt files</div>';
        return;
      }
      list.innerHTML = promptLibrary.map((p, i) => `
        <div class="prompt-list-item ${selectedPromptLibraryIdx === i ? 'active' : ''}" onclick="usePromptLibraryItem(${i})">
          <div style="font-weight:700">${p.name}</div>
          <div class="ctrl-mini">${p.path}</div>
        </div>
      `).join('');
    }
    function usePromptLibraryItem(idx) {
      const item = promptLibrary[idx];
      if (!item) return;
      selectedPromptLibraryIdx = idx;
      document.getElementById('prompt-editor-text').value = item.content || '';
      document.getElementById('ctrl-status').textContent = 'Prompt loaded from: ' + item.name;
      loadPromptLibrary();
    }
    function onLaunchdModeChange() {
      const mode = document.getElementById('c-launchd-mode').value;
      document.getElementById('row-start-interval').style.display = mode === 'job' ? 'block' : 'none';
    }
    function onTaskSourceTypeChange() {
      const type = document.getElementById('c-task-source-type').value || 'local';
      document.getElementById('row-task-source-local').style.display = type === 'local' ? 'block' : 'none';
      document.getElementById('row-task-source-github').style.display = type === 'github' ? 'block' : 'none';
      document.getElementById('row-task-source-linear').style.display = type === 'linear' ? 'block' : 'none';
    }

    function setWorkingDirValue(value) {
      const select = document.getElementById('c-working-dir');
      ensureOption(select, value);
      select.value = value || '.';
    }

    async function defaultCliCommand(tool, model) {
      const m = (model || '').trim();
      const modelArg = m ? `-m ${m}` : '';
      try {
        const res = await fetch('/api/resolve-cli-path?tool=' + encodeURIComponent(tool));
        const data = await res.json();
        if (data.command) return data.command;
        if (data.binary) {
          // Build command from resolved binary
          if (tool === 'opencode') return `${data.binary} run "$(/bin/cat {prompt_file})" --pure --dangerously-skip-permissions`;
          if (tool === 'claude') return `${data.binary} --print ${modelArg} --dangerously-skip-permissions "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
          if (tool === 'gemini') return `${data.binary} ${modelArg} -p "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
          return `/bin/cat {prompt_file} | ${data.binary} exec ${modelArg || '-m {model}'} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
        }
      } catch(e) {}
      // Fallback: use bare tool name
      if (tool === 'opencode') return `opencode run "$(/bin/cat {prompt_file})" --pure --dangerously-skip-permissions`;
      if (tool === 'claude') return `claude --print ${modelArg} --dangerously-skip-permissions "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
      if (tool === 'gemini') return `gemini ${modelArg} -p "$(cat {prompt_file})"`.replace(/\s{2,}/g, ' ').trim();
      return `/bin/cat {prompt_file} | codex exec ${modelArg || '-m {model}'} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
    }

    async function refreshCliCommand(force = false) {
      const provider = document.getElementById('c-provider').value;
      const tool = document.getElementById('c-cli-tool').value;
      const model = document.getElementById('c-model').value;
      const input = document.getElementById('c-cli-command');
      if (provider !== 'cli') return;
      const generated = await defaultCliCommand(tool, model);
      if (force || !input.value.trim()) input.value = generated;
    }

    async function openFolderPicker(target, startPath = '.') {
      folderPickerState.open = true;
      folderPickerState.target = target;
      folderPickerState.path = startPath || '.';
      document.getElementById('folder-backdrop').classList.add('open');
      await renderFolderPicker(folderPickerState.path);
    }

    function closeFolderPicker() {
      folderPickerState.open = false;
      folderPickerState.target = null;
      document.getElementById('folder-backdrop').classList.remove('open');
    }

    async function renderFolderPicker(path) {
      const data = await browseDirs(path || '.');
      if (data.error) {
        document.getElementById('ctrl-status').textContent = 'Folder error: ' + data.error;
        return;
      }
      folderPickerState.path = data.path || path || '.';
      folderPickerState.parent = data.parent || null;
      document.getElementById('folder-current-path').textContent = folderPickerState.path;
      const list = document.getElementById('folder-list');
      list.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'folder-item';
      head.style.cursor = 'default';
      head.innerHTML = `
        <div class="folder-item-name">Current folder</div>
        <div class="folder-item-meta">${data.path || '.'}</div>
      `;
      list.appendChild(head);

      const dirs = (data.items || []).filter(x => x.is_dir);
      if (!dirs.length) {
        const empty = document.createElement('div');
        empty.className = 'folder-empty';
        empty.textContent = 'No subfolders found';
        list.appendChild(empty);
        return;
      }

      dirs.forEach(dir => {
        const item = document.createElement('div');
        item.className = 'folder-item';
        item.innerHTML = `
          <div>
            <div class="folder-item-name">${dir.name}</div>
            <div class="folder-item-meta">${dir.path}</div>
          </div>
          <div class="folder-item-meta">ENTER</div>
        `;
        item.onclick = () => renderFolderPicker(dir.path);
        list.appendChild(item);
      });
    }

    function folderUp() {
      renderFolderPicker(folderPickerState.parent || '.');
    }

    function selectCurrentFolder() {
      const path = folderPickerState.path || '.';
      if (folderPickerState.target === 'working') {
        setWorkingDirValue(path);
        document.getElementById('ctrl-status').textContent = 'Working dir selected: ' + path;
      } else if (folderPickerState.target === 'task') {
        document.getElementById('c-task-source-local').value = path;
        document.getElementById('ctrl-status').textContent = 'Task source folder selected: ' + path;
      }
      closeFolderPicker();
    }

    async function loadCtrlAgents() {
      const res = await fetch('/api/agents');
      const data = await res.json();
      ctrlAgents = data.items || [];
      const list = document.getElementById('ctrl-agent-list');
      if (!ctrlAgents.length) {
        list.innerHTML = '<div class="ctrl-mini">No agents</div>';
        return;
      }
      list.innerHTML = ctrlAgents.map(a => `
        <div class="ctrl-list-item ${selectedAgentId===a.id?'active':''}" onclick="selectAgent('${a.id}')">
          <div style="font-weight:700">${a.id}</div>
          <div class="ctrl-mini">${a.role||''} · ${(a.provider||'cli')}</div>
        </div>`).join('');
      if (!selectedAgentId) selectAgent(ctrlAgents[0].id);
    }

    async function selectAgent(id) {
      selectedAgentId = id;
      const a = ctrlAgents.find(x => x.id === id);
      if (!a) return;
      document.getElementById('c-id').value = a.id || '';
      document.getElementById('c-role').value = a.role || '';
      document.getElementById('c-provider').value = a.provider || 'cli';
      document.getElementById('c-model').value = a.model || '';
      const env = ((a.runtime||{}).env)||{};
      const cmd = env.AGENT_CLI_COMMAND || '';
      const cli = (env.AGENT_CLI_TOOL || cmd.split(' ')[0] || 'codex').toLowerCase();
      document.getElementById('c-cli-tool').value = ['codex','claude','gemini','opencode'].includes(cli) ? cli : 'codex';
      document.getElementById('c-cli-command').value = cmd || defaultCliCommand(document.getElementById('c-cli-tool').value, a.model || '');
      const launchd = a.launchd || {};
      const taskSource = a.task_source || {};
      const taskSourceType = taskSource.type || 'local';
      document.getElementById('c-launchd-mode').value = launchd.mode || 'daemon';
      document.getElementById('c-start-interval').value = String(a.start_interval_seconds || launchd.start_interval || '');
      document.getElementById('c-label-prefix').value = launchd.label_prefix || 'com.agentctrl';
      const rt = a.runtime || {};
      initWorkingDirOptions(rt.working_dir || a.id || '.');
      document.getElementById('c-task-source-type').value = taskSourceType;
      document.getElementById('c-task-source-local').value = taskSource.path || '';
      document.getElementById('c-task-source-github').value = taskSource.repo || '';
      document.getElementById('c-task-source-linear').value = taskSource.team || '';
      onTaskSourceTypeChange();
      document.getElementById('c-python-bin').value = rt.python_bin || '/usr/bin/python3';
      document.getElementById('c-runner-path').value = rt.runner_path || '';
      document.getElementById('c-run-without-tasks').checked = !!rt.run_without_tasks;
      onLaunchdModeChange();
      const p = await fetch('/api/agents/' + id + '/prompt').then(r => r.json());
      document.getElementById('c-prompt').value = p.prompt || '';
      document.getElementById('ctrl-prompt-path').textContent = p.path || '-';
      const d = await fetch('/api/agents/' + id + '/docs').then(r => r.json()).catch(() => ({docs:'', path:'-'}));
      document.getElementById('c-docs').value = d.docs || '';
      document.getElementById('ctrl-docs-path').textContent = d.path || '-';
      document.getElementById('ctrl-status').textContent = 'Selected: ' + id;
      loadCtrlAgents();
    }

    function newAgentForm() {
      selectedAgentId = null;
      document.getElementById('c-id').value = '';
      document.getElementById('c-role').value = '';
      document.getElementById('c-provider').value = 'cli';
      document.getElementById('c-cli-tool').value = 'codex';
      document.getElementById('c-cli-command').value = defaultCliCommand('codex', '');
      document.getElementById('c-model').value = '';
      document.getElementById('c-launchd-mode').value = 'daemon';
      document.getElementById('c-start-interval').value = '';
      document.getElementById('c-label-prefix').value = 'com.agentctrl';
      initWorkingDirOptions('.');
      document.getElementById('c-task-source-type').value = 'local';
      document.getElementById('c-task-source-local').value = '';
      document.getElementById('c-task-source-github').value = '';
      document.getElementById('c-task-source-linear').value = '';
      onTaskSourceTypeChange();
      document.getElementById('c-python-bin').value = '/usr/bin/python3';
      document.getElementById('c-runner-path').value = '';
      document.getElementById('c-run-without-tasks').checked = false;
      onLaunchdModeChange();
      document.getElementById('c-prompt').value = '';
      document.getElementById('c-docs').value = '';
      document.getElementById('ctrl-prompt-path').textContent = '-';
      document.getElementById('ctrl-docs-path').textContent = '-';
      document.getElementById('ctrl-status').textContent = 'New agent form';
    }

    function buildPayload() {
      const id = document.getElementById('c-id').value.trim();
      const role = document.getElementById('c-role').value.trim();
      const provider = document.getElementById('c-provider').value;
      const cli_tool = document.getElementById('c-cli-tool').value;
      const cli_command = document.getElementById('c-cli-command').value.trim();
      const model = document.getElementById('c-model').value.trim();
      const launchdMode = document.getElementById('c-launchd-mode').value;
      const startInterval = parseInt(document.getElementById('c-start-interval').value || '0', 10) || 0;
      const labelPrefix = document.getElementById('c-label-prefix').value.trim() || 'com.agentctrl';
      const workingDir = document.getElementById('c-working-dir').value.trim() || '.';
      const taskSourceType = document.getElementById('c-task-source-type').value || 'local';
      const taskSourceLocal = document.getElementById('c-task-source-local').value.trim();
      const taskSourceGithub = document.getElementById('c-task-source-github').value.trim();
      const taskSourceLinear = document.getElementById('c-task-source-linear').value.trim();
      const pythonBin = document.getElementById('c-python-bin').value.trim() || '/usr/bin/python3';
      const runnerPath = document.getElementById('c-runner-path').value.trim();
      const runWithoutTasks = !!document.getElementById('c-run-without-tasks').checked;
      const prompt = document.getElementById('c-prompt').value;
      if (provider === 'cli' && !cli_command.includes('{prompt_file}')) {
        throw new Error('CLI command must include {prompt_file}');
      }
      const taskSource = { type: taskSourceType };
      if (taskSourceType === 'local' && taskSourceLocal) taskSource.path = taskSourceLocal;
      if (taskSourceType === 'github' && taskSourceGithub) taskSource.repo = taskSourceGithub;
      if (taskSourceType === 'linear' && taskSourceLinear) taskSource.team = taskSourceLinear;
      const states = taskSourceType === 'github'
        ? {
            trigger: ['po-ready'],
            in_progress: 'dev-in-progress',
            next_state: 'dev-done',
            done_label: 'dev-done',
            requeue_state: 'po-ready',
          }
        : {};
      return {
        id, role, provider, cli_tool, cli_command, model, prompt,
        instruction: prompt,
        task_source: taskSource,
        states,
        runtime: {
          working_dir: workingDir,
          python_bin: pythonBin,
          run_without_tasks: runWithoutTasks,
          ...(runnerPath ? { runner_path: runnerPath } : {}),
          lock: `data/agents/${id || 'agent'}/.run.lock`,
          log: `data/agents/${id || 'agent'}/${id || 'agent'}.log`,
          db: `data/agents/${id || 'agent'}/state.db`,
          runner_path: runnerPath || 'runner.py',
        },
        start_interval_seconds: launchdMode === 'job' ? startInterval : 0,
        launchd: {
          mode: launchdMode,
          label_prefix: labelPrefix,
          start_interval: launchdMode === 'job' ? startInterval : 0,
          keep_alive: launchdMode === 'daemon',
        }
      };
    }

    async function saveAgent() {
      let payload;
      try {
        payload = buildPayload();
      } catch (e) {
        document.getElementById('ctrl-status').textContent = 'Error: ' + (e?.message || String(e));
        return;
      }
      const isUpdate = !!selectedAgentId;
      const url = isUpdate ? '/api/agents/' + selectedAgentId : '/api/agents';
      const method = isUpdate ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers:{'content-type':'application/json'}, body: JSON.stringify(payload) });
      const data = await res.json();
      if (data.error) {
        document.getElementById('ctrl-status').textContent = 'Error: ' + data.error;
        return;
      }
      if (payload.prompt !== undefined) {
        await fetch('/api/agents/' + (selectedAgentId || payload.id) + '/prompt', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prompt: payload.prompt }),
        });
      }
      const docs = document.getElementById('c-docs').value;
      await fetch('/api/agents/' + (selectedAgentId || payload.id) + '/docs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ docs }),
      });
      selectedAgentId = (data.agent||{}).id || payload.id;
      document.getElementById('ctrl-status').textContent = 'Saved: ' + selectedAgentId;
      await loadCtrlAgents();
      if (selectedAgentId) await selectAgent(selectedAgentId);
    }

    async function deleteAgent() {
      if (!selectedAgentId) return;
      if (!confirm('Delete agent ' + selectedAgentId + '?')) return;
      const res = await fetch('/api/agents/' + selectedAgentId, { method:'DELETE' });
      const data = await res.json();
      if (data.error) {
        document.getElementById('ctrl-status').textContent = 'Error: ' + data.error;
        return;
      }
      document.getElementById('ctrl-status').textContent = 'Deleted: ' + selectedAgentId;
      newAgentForm();
      await loadCtrlAgents();
    }
    async function duplicateAgent() {
      if (!selectedAgentId) return;
      const newId = prompt('Enter new ID for duplicate:', selectedAgentId + '-copy');
      if (!newId) return;
      const res = await fetch('/api/agents/' + selectedAgentId + '/duplicate', { 
        method:'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ new_id: newId })
      });
      const data = await res.json();
      if (data.error) {
        alert('Error: ' + data.error);
        return;
      }
      document.getElementById('ctrl-status').textContent = 'Duplicated: ' + (data.id || '');
      await loadCtrlAgents();
      if (data.id) await selectAgent(data.id);
    }

    async function loadRuntimeConfig() {
      const settings = await fetch('/api/settings').then(r => r.json());
      const secrets = await fetch('/api/secrets').then(r => r.json());
      setKvRows('ctrl-settings-list', settings.items || {}, DEFAULT_RUNTIME_SETTINGS);
      setKvRows('ctrl-secrets-list', secrets.items || {}, DEFAULT_RUNTIME_SECRETS);
      document.getElementById('ctrl-status').textContent = 'Runtime config loaded';
      await loadRuntimeInspector();
    }
    async function saveRuntimeConfig() {
      try {
        const settings = kvRowsToObj('ctrl-settings-list');
        const secrets = kvRowsToObj('ctrl-secrets-list');
        await fetch('/api/settings', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({items:settings}) });
        await fetch('/api/secrets', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({items:secrets}) });
        document.getElementById('ctrl-status').textContent = 'Runtime config saved';
      } catch (e) {
        document.getElementById('ctrl-status').textContent = 'Config save error';
      }
    }
    async function testNotification() {
      const res = await fetch('/api/test/notification', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({}) });
      const data = await res.json();
      document.getElementById('ctrl-status').textContent = data.ok ? 'Notification sent' : ('Notification error: ' + data.error);
    }
    async function loadRuntimeInspector(inline = false) {
      const box = inline ? document.getElementById('ctrl-runtime-inspector-inline') : document.getElementById('runtime-inspector-pre');
      if (!box) return;
      box.innerHTML = '<div class="ctrl-mini">Loading...</div>';
      const data = await fetch('/api/runtime-inspector').then(r => r.json()).catch(e => ({ error: String(e) }));
      if (data.error) {
        box.innerHTML = `<div class="ctrl-mini">Inspector error: ${String(data.error)}</div>`;
        return;
      }
      const items = data.items || [];
      if (!items.length) {
        box.innerHTML = '<div class="ctrl-mini">No runtime data</div>';
        return;
      }
      const esc = (s) => String(s ?? '').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
      box.innerHTML = items.map(a => {
        const t = a.db?.tables || {};
        const events = (a.db?.last_events || []).map(e => {
          const ts = (e.created_at || '').split('T')[1]?.slice(0,8) || '';
          const tid = e.task_identifier || '-';
          const title = e.task_title || '';
          return `<div class="ins-event">[${esc(ts)}] ${esc(e.event_type)} · ${esc(tid)} ${esc(title)}</div>`;
        }).join('') || '<div class="ins-event">No events</div>';
        const lockContent = a.lock?.exists ? esc(a.lock?.content || '') : 'No lock file';
        return `
          <div class="ins-card">
            <div class="ins-card-head">
              <div class="ins-card-title">${esc(a.id)}</div>
              <div class="ins-pill">${a.db?.exists ? 'DB OK' : 'DB MISS'}</div>
            </div>
            <div class="ins-meta">DB: ${esc(a.db_path || '-')}</div>
            <div class="ins-meta">LOCK: ${esc(a.lock_path || '-')}</div>
            <div class="ins-kv">
              <div class="ins-kv-key">runs</div><div class="ins-kv-val">${esc(t.runs ?? '-')}</div>
              <div class="ins-kv-key">handoffs</div><div class="ins-kv-val">${esc(t.handoffs ?? '-')}</div>
              <div class="ins-kv-key">cooldowns</div><div class="ins-kv-val">${esc(t.cooldowns ?? '-')}</div>
              <div class="ins-kv-key">agent_events</div><div class="ins-kv-val">${esc(t.agent_events ?? '-')}</div>
              <div class="ins-kv-key">kv_store</div><div class="ins-kv-val">${esc(t.kv_store ?? '-')}</div>
            </div>
            <div class="ins-sub">Last Events</div>
            <div class="ins-events">${events}</div>
            <div class="ins-sub">Lock Content</div>
            <div class="ins-lock">${lockContent}</div>
          </div>
        `;
      }).join('');
    }
    async function browseDirs(path) {
      const q = path ? ('?path=' + encodeURIComponent(path)) : '';
      const res = await fetch('/api/fs/dirs' + q);
      return await res.json();
    }
    async function pickWorkingDir() {
      const cur = document.getElementById('c-working-dir').value.trim() || '.';
      await openFolderPicker('working', cur);
    }
    async function pickTaskSourceDir() {
      const cur = document.getElementById('c-task-source-local').value.trim() || '.';
      await openFolderPicker('task', cur);
    }
    document.getElementById('c-launchd-mode').addEventListener('change', onLaunchdModeChange);
    document.getElementById('c-cli-tool').addEventListener('change', () => refreshCliCommand(true));
    document.getElementById('c-task-source-type').addEventListener('change', onTaskSourceTypeChange);
    document.getElementById('c-provider').addEventListener('change', () => refreshCliCommand(false));
    document.getElementById('c-model').addEventListener('change', () => refreshCliCommand(false));
    bindInfoTooltips();
  </script>
</body>
</html>
"""

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Agent Control Office server")
    parser.add_argument("--api-only", action="store_true", help="Run API/server only without browser-oriented startup noise")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Bind port (default: 8080, use 0 for ephemeral)")
    args = parser.parse_args()

    def _watch_for_changes() -> None:
        enabled = os.getenv("AGENT_CTRL_AUTO_RELOAD", "1").lower() in {"1", "true", "yes", "on"}
        if args.api_only:
            enabled = False
        if not enabled:
            return
        watch_roots = [
            PROJECT_ROOT / "office.py",
            PROJECT_ROOT / "engine",
        ]
        mtimes: dict[str, float] = {}
        last_restart_ts = 0.0
        while True:
            try:
                changed = False
                files: list[Path] = []
                for root in watch_roots:
                    if root.is_file():
                        files.append(root)
                    elif root.exists():
                        files.extend(root.rglob("*.py"))
                for f in files:
                    try:
                        mtime = f.stat().st_mtime
                    except OSError:
                        continue
                    key = str(f)
                    old = mtimes.get(key)
                    if old is None:
                        mtimes[key] = mtime
                        continue
                    if mtime > old:
                        changed = True
                        break
                if changed:
                    now = time.time()
                    # debounce/cooldown to avoid restart storms on rapid file churn
                    if now - last_restart_ts < 2.0:
                        time.sleep(0.5)
                        continue
                    last_restart_ts = now
                    logging.info("Detected source change, restarting office server...")
                    os.execv(sys.executable, [sys.executable, *sys.argv])
            except Exception:
                pass
            time.sleep(1.0)

    if not args.api_only:
        threading.Thread(target=_watch_for_changes, daemon=True).start()

    with ThreadedHTTPServer((args.host, args.port), OfficeHandler) as httpd:
        bound_host, bound_port = httpd.server_address[0], httpd.server_address[1]
        if args.api_only:
            print(json.dumps({"port": bound_port, "host": bound_host}), flush=True)
        else:
            print(f"Agent Control Office Ready at http://{bound_host}:{bound_port}", flush=True)
        httpd.serve_forever()

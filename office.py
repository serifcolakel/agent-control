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

TEMPLATE = (PROJECT_ROOT / "templates" / "office.html").read_text(encoding="utf-8")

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

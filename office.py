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
from engine.control_plane import ControlPlane
from engine.legacy_import import import_legacy_folders

# --- CONFIGURATION ---
LINEAR_API_KEY = os.getenv("LINEAR_API_KEY", "")
PROJECT_ROOT = Path(__file__).resolve().parent
REGISTRY_PATH = Path(os.getenv("AGENT_CTRL_REGISTRY_PATH", str(PROJECT_ROOT / "registry.json")))
SERVICE_FILTER = os.getenv("AGENT_CTRL_SERVICE_FILTER", "agentctrl")
control_plane = ControlPlane(REGISTRY_PATH, PROJECT_ROOT)

from engine.office_engine import OfficeEngine
from engine.sysinfo import get_system_info, get_managed_services
from engine.agent_manager import AgentManager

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
manager = AgentManager(REGISTRY_PATH, PROJECT_ROOT)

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

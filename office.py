from __future__ import annotations

import http.server
import logging
import json
import argparse
import os
import sys
import time
import threading
from socketserver import ThreadingMixIn
from pathlib import Path
from urllib.parse import unquote, urlparse

from engine.control_plane import ControlPlane
from engine.sysinfo import get_system_info
from engine.agent_manager import AgentManager
from engine import routes

# --- CONFIGURATION ---
PROJECT_ROOT = Path(__file__).resolve().parent
REGISTRY_PATH = Path(os.getenv("AGENT_CTRL_REGISTRY_PATH", str(PROJECT_ROOT / "registry.json")))
SERVICE_FILTER = os.getenv("AGENT_CTRL_SERVICE_FILTER", "agentctrl")
control_plane = ControlPlane(REGISTRY_PATH, PROJECT_ROOT)
SERVER_START_TIME = time.time()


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
            routes.handle_get_index(self, TEMPLATE)
        elif path == "/api/health":
            routes.handle_get_health(self, SERVER_START_TIME, control_plane)
        elif path == "/api/stream":
            routes.handle_get_stream(self, manager)
        elif path == "/api/version":
            routes.handle_get_version(self, PROJECT_ROOT)
        elif path == "/api/sysinfo":
            routes.handle_get_sysinfo(self, get_system_info, SERVICE_FILTER)
        elif path.startswith("/assets/"):
            routes.handle_get_asset(self, PROJECT_ROOT, path)
        elif path == "/api/agents":
            routes.handle_get_agents(self, control_plane)
        elif path == "/api/agents/states":
            routes.handle_get_agent_states(self, manager)
        elif path.startswith("/api/agents/") and path.endswith("/prompt"):
            routes.handle_get_agent_prompt(self, control_plane, path.split("/")[-2])
        elif path.startswith("/api/agents/") and path.endswith("/preview-prompt"):
            routes.handle_get_agent_prompt_preview(self, control_plane, path.split("/")[-2])
        elif path.startswith("/api/agents/") and path.endswith("/docs"):
            routes.handle_get_agent_docs(self, control_plane, parsed.query, path.split("/")[-2])
        elif path.startswith("/api/agents/") and path.endswith("/tasks"):
            routes.handle_get_agent_tasks(self, control_plane, parsed.query, path.split("/")[-2])
        elif path.startswith("/api/agents/") and path.endswith("/task-preview"):
            routes.handle_get_agent_task_preview(self, control_plane, path.split("/")[-2])
        elif path.startswith("/api/agents/") and path.endswith("/runs"):
            routes.handle_get_agent_runs(self, manager, path.split("/")[-2], parsed.query)
        elif path == "/api/fs/dirs":
            routes.handle_get_directories(self, control_plane, parsed.query)
        elif path == "/api/terminal/open":
            routes.handle_get_terminal_open(self, parsed.query)
        elif path == "/api/settings":
            routes.handle_get_settings(self, control_plane)
        elif path == "/api/settings/cli-tools":
            routes.handle_get_cli_tools(self)
        elif path == "/api/cli-install/status":
            routes.handle_get_cli_install_status(self)
        elif path == "/api/skills":
            routes.handle_get_skills(self, PROJECT_ROOT)
        elif path == "/api/secrets":
            routes.handle_get_secrets(self, control_plane, parsed.query)
        elif path == "/api/prompts":
            routes.handle_get_prompts(self, PROJECT_ROOT)
        elif path == "/api/runtime-inspector":
            routes.handle_get_runtime_inspector(self, manager)
        elif path == "/api/resolve-cli-path":
            routes.handle_get_resolve_cli_path(self, parsed.query)
        elif path == "/api/cli-models":
            routes.handle_get_cli_models(self, parsed.query)
        elif path == "/api/git/projects":
            routes.handle_get_git_projects(self, control_plane)
        elif path == "/api/hooks":
            routes.handle_get_hooks(self, control_plane, parsed.query)
        elif path == "/auth/github":
            routes.handle_github_login(self, control_plane)
        elif path == "/auth/github/callback":
            routes.handle_github_callback(self, control_plane, parsed)
        elif path == "/auth/logout":
            routes.handle_github_logout(self)
        else:
            self.send_error(404)

    def do_POST(self):
        path = self.path
        if path.startswith("/api/agent/") and path.endswith("/action"):
            routes.handle_post_agent_action(self, manager, path)
        elif path.startswith("/api/agents/") and path.endswith("/duplicate"):
            routes.handle_post_duplicate_agent(self, control_plane, manager, path)
        elif path == "/api/agents":
            routes.handle_post_create_agent(self, control_plane, manager)
        elif path.startswith("/api/agents/") and path.endswith("/prompt"):
            routes.handle_post_set_prompt(self, control_plane, path)
        elif path.startswith("/api/agents/") and path.endswith("/docs"):
            routes.handle_post_set_agent_docs(self, control_plane, path)
        elif path == "/api/import/legacy":
            routes.handle_post_import_legacy(self, control_plane, manager, PROJECT_ROOT)
        elif path == "/api/settings":
            routes.handle_post_settings(self, control_plane)
        elif path == "/api/settings/cli-tools":
            routes.handle_post_cli_tools(self)
        elif path == "/api/cli-install":
            routes.handle_post_cli_install(self)
        elif path == "/api/secrets":
            routes.handle_post_secrets(self, control_plane)
        elif path == "/api/test/notification":
            routes.handle_post_test_notification(self, control_plane)
        elif path == "/api/prompt/improve":
            routes.handle_post_improve_prompt(self, control_plane)
        elif path.startswith("/api/agents/") and path.endswith("/test-provider"):
            routes.handle_post_test_provider(self, control_plane, unquote(path.split("/")[-2]))
        elif path == "/api/git/clone-sync":
            routes.handle_post_git_clone_sync(self, control_plane)
        elif path == "/api/git/projects":
            routes.handle_post_git_project(self, control_plane)
        elif path == "/api/hooks":
            routes.handle_post_hooks(self, control_plane)
        else:
            self.send_error(404)

    def do_PUT(self):
        if self.path.startswith("/api/hooks/"):
            routes.handle_put_hook(self, control_plane, self.path)
        elif self.path.startswith("/api/agents/"):
            routes.handle_put_update_agent(self, control_plane, manager, self.path)
        else:
            self.send_error(404)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/hooks/"):
            routes.handle_delete_hook(self, control_plane, self.path)
        elif path.startswith("/api/agents/"):
            routes.handle_delete_agent(self, control_plane, manager, self.path)
        elif path == "/api/git/projects":
            routes.handle_delete_git_project(self, control_plane, parsed.query)
        else:
            self.send_error(404)

    def _send_json(self, data):
        try:
            self.send_response(200)
            self._write_cors_headers()
            self.send_header("Content-type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())
        except (BrokenPipeError, ConnectionResetError):
            return


class ThreadedHTTPServer(ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        exctype, value = sys.exc_info()[:2]
        if exctype is ConnectionResetError or (isinstance(value, OSError) and getattr(value, 'errno', None) == 54):
            return
        super().handle_error(request, client_address)


manager = AgentManager(REGISTRY_PATH, PROJECT_ROOT)
TEMPLATE = (PROJECT_ROOT / "templates" / "office.html").read_text(encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Agent Control Office server")
    parser.add_argument("--api-only", action="store_true", help="Run API/server only without browser-oriented startup noise")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8080, help="Bind port (default: 8080, use 0 for ephemeral)")
    args = parser.parse_args()

    if not args.api_only:
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(message)s"
        )

    def _watch_for_changes() -> None:
        enabled = os.getenv("AGENT_CTRL_AUTO_RELOAD", "1").lower() in {"1", "true", "yes", "on"}
        if args.api_only:
            enabled = False
        if not enabled:
            return
        watch_roots = [
            PROJECT_ROOT / "office.py",
            PROJECT_ROOT / "runner.py",
            PROJECT_ROOT / "engine",
            PROJECT_ROOT / "templates" / "office.html",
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
                    if now - last_restart_ts < 2.0:
                        time.sleep(0.5)
                        continue
                    last_restart_ts = now
                    logging.info("Detected source change, restarting office server...")
                    os.execv(sys.executable, [sys.executable, *sys.argv])
            except Exception as exc:
                logging.warning("Watch error: %s", exc)
            time.sleep(1.0)

    if not args.api_only:
        threading.Thread(target=_watch_for_changes, daemon=True).start()

    with ThreadedHTTPServer((args.host, args.port), OfficeHandler) as httpd:
        httpd.project_root = PROJECT_ROOT
        bound_host, bound_port = httpd.server_address[0], httpd.server_address[1]
        if args.api_only:
            print(json.dumps({"port": bound_port, "host": bound_host}), flush=True)
        else:
            logging.info("Agent Control Office Ready at http://%s:%s", bound_host, bound_port)
        httpd.serve_forever()

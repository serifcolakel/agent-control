"""HTTP route handlers for the Office server."""

from __future__ import annotations

import json
import logging
import os
import platform
import re
import shlex
import shutil
import signal
import sqlite3
import subprocess
import tempfile
import threading
import time
import urllib.request
from contextlib import suppress
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlencode

# ── In-memory OAuth state store (TTL: 10 minutes) ─────────────────────────
import secrets as _secrets_mod
import time as _time_mod

_oauth_states: dict[str, float] = {}  # state -> expires_at
_oauth_states_lock = threading.Lock()
_OAUTH_STATE_TTL = 600  # seconds


def _register_oauth_state(state: str) -> None:
    """Store a new OAuth state with TTL."""
    expires_at = _time_mod.monotonic() + _OAUTH_STATE_TTL
    with _oauth_states_lock:
        # Prune expired states
        now = _time_mod.monotonic()
        expired = [k for k, v in _oauth_states.items() if v < now]
        for k in expired:
            del _oauth_states[k]
        _oauth_states[state] = expires_at


def _consume_oauth_state(state: str) -> bool:
    """Return True if state is valid and not expired, then remove it."""
    with _oauth_states_lock:
        expires_at = _oauth_states.pop(state, None)
        if expires_at is None:
            return False
        return _time_mod.monotonic() < expires_at


# ── Generic TTL cache (15-minute default) ────────────────────────────────
_cache_store: dict[str, tuple[float, Any]] = {}

def _cache_get(key: str) -> Any | None:
    entry = _cache_store.get(key)
    if entry is None:
        return None
    expires_at, value = entry
    if _time_mod.monotonic() < expires_at:
        return value
    del _cache_store[key]
    return None

def _cache_set(key: str, value: Any, ttl: int = 900) -> None:
    _cache_store[key] = (_time_mod.monotonic() + ttl, value)


def _shell_command(command: str) -> list[str]:
    if platform.system() == "Windows":
        return ["cmd", "/c", command]
    return ["/bin/sh", "-lc", command]


def _kill_process_platform(proc: subprocess.Popen) -> None:
    try:
        if proc.poll() is not None:
            return
        if platform.system() == "Windows":
            proc.kill()
        else:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception as exc:
        logging.warning("routes: kill process failed for pid %s: %s", proc.pid, exc)
        try:
            proc.kill()
        except Exception:
            pass


# --- GET handlers ---

def handle_get_index(handler: Any, template: str) -> None:
    handler.send_response(200)
    handler.send_header("Content-type", "text/html")
    handler.end_headers()
    handler.wfile.write(template.encode())


def handle_get_stream(handler: Any, manager: Any) -> None:
    handler.send_response(200)
    handler._write_cors_headers()
    handler.send_header("Content-Type", "text/event-stream")
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("Connection", "keep-alive")
    handler.end_headers()
    try:
        while True:
            handler.wfile.write(f"data: {json.dumps(manager.get_all_states())}\n\n".encode())
            handler.wfile.flush()
            time.sleep(5)
    except (ConnectionResetError, BrokenPipeError):
        logging.debug("Stream connection closed by peer.")
    except Exception as e:
        logging.debug("Stream exception: %s", e)


def handle_get_health(handler: Any, server_start_time: float, control_plane: Any) -> None:
    agents = control_plane.list_agents()
    handler._send_json({
        "ok": True,
        "agents": len(agents),
        "uptime_seconds": time.time() - server_start_time,
    })


def handle_get_version(handler: Any, project_root: Path) -> None:
    try:
        office_mtime = int((project_root / "office.py").stat().st_mtime)
    except Exception as exc:
        logging.warning("routes: stat office.py failed: %s", exc)
        office_mtime = 0
    handler._send_json({"version": office_mtime})


def handle_get_sysinfo(handler: Any, get_system_info_func: Callable[..., dict[str, Any]], service_filter: str = "agentctrl") -> None:
    project_root = getattr(handler, "server", None) and getattr(handler.server, "project_root", None)
    handler._send_json(get_system_info_func(service_filter, project_root=project_root))


def handle_get_asset(handler: Any, project_root: Path, path: str) -> None:
    asset = (project_root / path.lstrip("/")).resolve()
    assets_root = (project_root / "assets").resolve()
    if not str(asset).startswith(str(assets_root)) or not asset.exists() or not asset.is_file():
        handler.send_error(404)
        return
    ctype = "application/octet-stream"
    if asset.suffix.lower() == ".ico":
        ctype = "image/x-icon"
    elif asset.suffix.lower() == ".png":
        ctype = "image/png"
    elif asset.suffix.lower() == ".svg":
        ctype = "image/svg+xml"
    elif asset.suffix.lower() == ".css":
        ctype = "text/css; charset=utf-8"
    elif asset.suffix.lower() == ".js":
        ctype = "application/javascript; charset=utf-8"
    handler.send_response(200)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Cache-Control", "no-cache")
    handler.end_headers()
    with suppress(BrokenPipeError, ConnectionResetError):
        handler.wfile.write(asset.read_bytes())



def handle_get_agents(handler: Any, control_plane: Any) -> None:
    handler._send_json({"items": control_plane.list_agents()})


def handle_get_agent_states(handler: Any, manager: Any) -> None:
    handler._send_json(manager.get_all_states())


def handle_get_agent_prompt(handler: Any, control_plane: Any, agent_id: str) -> None:
    try:
        handler._send_json(control_plane.get_prompt(agent_id))
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_agent_prompt_preview(handler: Any, control_plane: Any, agent_id: str) -> None:
    """Resolve {{VAR}} template variables for the agent's prompt and return both the
    original text and the rendered text, plus a table of which variables resolved to what."""
    try:
        agents = control_plane.list_agents()
        agent = next((a for a in agents if a.get("id") == agent_id), None)
        if not agent:
            handler._send_json({"error": f"Agent '{agent_id}' not found"})
            return

        # Build resolution context: agent runtime.env first, then settings, then secrets, then os.env
        runtime = agent.get("runtime") or {}
        agent_env: dict[str, str] = runtime.get("env") or {}

        settings_resp = control_plane.get_settings()
        secrets_resp = control_plane.get_secrets(reveal=True)
        settings: dict[str, str] = settings_resp.get("items") or {}
        secrets: dict[str, str] = secrets_resp.get("items") or {}

        # Merged resolution order: agent_env > secrets > settings > os.environ
        merged: dict[str, str] = {}
        for d in (dict(os.environ), settings, secrets, agent_env):
            for k, v in d.items():
                if v is not None:
                    merged[k] = str(v)

        # Get the prompt text
        try:
            prompt_data = control_plane.get_prompt(agent_id)
            prompt_text: str = prompt_data.get("prompt") or ""
        except Exception as exc:
            logging.warning("handle_get_prompt: failed for %s: %s", agent_id, exc)
            prompt_text = ""

        # Find all {{VAR}} variables in the prompt
        var_names = list(dict.fromkeys(re.findall(r"\{\{(\w+)\}\}", prompt_text)))

        # Build resolution table
        resolution: list[dict[str, str]] = []
        for var in var_names:
            # Determine which source resolved it
            if var in agent_env:
                source = "agent.runtime.env"
                value = str(agent_env[var])
            elif var in secrets:
                source = "secret"
                value = "***"  # mask secret values in preview
            elif var in settings:
                source = "setting"
                value = str(settings[var])
            elif var in os.environ:
                source = "os.environ"
                value = str(os.environ[var])
            else:
                source = "unresolved"
                value = ""
            resolution.append({"var": var, "value": value, "source": source})

        # Render the prompt (mask secrets in rendered text too)
        def _replace(m: re.Match) -> str:
            key = m.group(1)
            val = merged.get(key)
            if val is not None:
                if key in secrets:
                    return "***"
                return val
            return m.group(0)

        rendered = re.sub(r"\{\{(\w+)\}\}", _replace, prompt_text)

        handler._send_json({
            "agent_id": agent_id,
            "variables": resolution,
            "prompt_raw": prompt_text,
            "prompt_rendered": rendered,
        })
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_agent_docs(handler: Any, control_plane: Any, query_string: str, agent_id: str) -> None:
    try:
        working_dir = parse_qs(query_string).get("working_dir", [None])[0]
        handler._send_json(control_plane.get_agent_docs(agent_id, working_dir=working_dir))
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_agent_tasks(handler: Any, control_plane: Any, query_string: str, agent_id: str) -> None:
    try:
        source = parse_qs(query_string).get("source", [None])[0]
        handler._send_json(control_plane.list_tasks(agent_id, source))
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_directories(handler: Any, control_plane: Any, query_string: str) -> None:
    try:
        req_path = parse_qs(query_string).get("path", [None])[0]
        handler._send_json(control_plane.list_directories(req_path))
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_terminal_open(handler: Any, query_string: str) -> None:
    """Open Terminal.app in the given directory (macOS only)."""
    try:
        params = parse_qs(query_string)
        dir_path = (params.get("dir") or [None])[0]
        if not dir_path:
            handler._send_json({"error": "Missing 'dir' query parameter"})
            return
        if platform.system() != "Darwin":
            handler._send_json({"error": "Only supported on macOS"})
            return
        resolved = Path(dir_path).expanduser().resolve()
        if not resolved.is_dir():
            handler._send_json({"error": f"Directory does not exist: {resolved}"})
            return
        subprocess.Popen(
            ["open", "-a", "Terminal", str(resolved)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        handler._send_json({"ok": True, "dir": str(resolved)})
    except Exception as e:
        logging.warning("routes: handle_get_terminal_open failed: %s", e)
        handler._send_json({"error": str(e)})


def handle_get_settings(handler: Any, control_plane: Any) -> None:
    handler._send_json(control_plane.get_settings())


def handle_get_secrets(handler: Any, control_plane: Any, query_string: str) -> None:
    reveal = parse_qs(query_string).get("reveal", ["false"])[0].lower() == "true"
    handler._send_json(control_plane.get_secrets(reveal=reveal))


def handle_get_prompts(handler: Any, project_root: Path) -> None:
    try:
        items: list[dict[str, Any]] = []
        for base in (project_root / "engine" / "prompts", project_root / "reference"):
            if not base.exists():
                continue
            for p in sorted(base.glob("*.md")):
                try:
                    content = p.read_text(encoding="utf-8")
                except Exception as exc:
                    logging.warning("handle_get_prompts: failed to read %s: %s", p, exc)
                    content = ""
                items.append({"name": p.name, "path": str(p), "content": content})
        handler._send_json({"items": items})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_runtime_inspector(handler: Any, manager: Any) -> None:
    try:
        handler._send_json(manager.get_runtime_inspector())
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_resolve_cli_path(handler: Any, query_string: str) -> None:
    try:
        tool = parse_qs(query_string).get("tool", ["codex"])[0]
        from engine.control_plane import _resolve_cli_binary, _default_cli_command
        binary = _resolve_cli_binary(tool)
        command = _default_cli_command(tool, "")
        handler._send_json({"tool": tool, "binary": binary, "command": command})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_cli_models(handler: Any, query_string: str) -> None:
    try:
        args = parse_qs(query_string)
        tool_id = args.get("tool", ["codex"])[0].strip().lower()
        provider = args.get("provider", ["cli"])[0].strip().lower()

        cache_key = f"cli_models:{tool_id}:{provider}"
        cached = _cache_get(cache_key)
        if cached is not None:
            handler._send_json(cached)
            return

        if provider == "claude":
            models = [
                {"value": "claude-3-5-sonnet-latest", "label": "Claude 3.5 Sonnet (Latest)"},
                {"value": "claude-3-5-haiku-latest", "label": "Claude 3.5 Haiku (Latest)"},
                {"value": "claude-3-opus-latest", "label": "Claude 3 Opus (Latest)"},
                {"value": "claude-3-5-sonnet-20241022", "label": "Claude 3.5 Sonnet (20241022)"},
                {"value": "claude-3-5-haiku-20241022", "label": "Claude 3.5 Haiku (20241022)"},
                {"value": "claude-3-opus-20240229", "label": "Claude 3 Opus (20240229)"}
            ]
            resp = {"items": models}
            _cache_set(cache_key, resp)
            handler._send_json(resp)
            return

        if provider == "noop":
            resp = {"items": []}
            _cache_set(cache_key, resp)
            handler._send_json(resp)
            return

        if provider == "cli":
            from engine.config import get_cli_tools
            from engine.control_plane import _resolve_cli_binary
            
            tools = get_cli_tools()
            tool_config = next((t for t in tools if t.get("id") == tool_id), None)
            
            if tool_config and tool_config.get("models_command"):
                cmd_str = tool_config["models_command"]
                cmd_parts = shlex.split(cmd_str)
                if cmd_parts:
                    binary_name = cmd_parts[0]
                    binary_path = _resolve_cli_binary(binary_name)
                    if binary_path:
                        cmd_parts[0] = binary_path
                    
                    try:
                        res = subprocess.run(cmd_parts, capture_output=True, text=True, timeout=5.0)
                        if res.returncode == 0:
                            output = res.stdout.strip()
                            # Try parsing as JSON first (like codex debug models)
                            if (output.startswith("{") and output.endswith("}")) or (output.startswith("[") and output.endswith("]")):
                                try:
                                    data = json.loads(output)
                                    if isinstance(data, dict) and "models" in data:
                                        models_data = data["models"]
                                        if isinstance(models_data, list):
                                            items = [{"value": m.get("slug"), "label": m.get("display_name", m.get("slug"))} for m in models_data if isinstance(m, dict) and m.get("slug")]
                                            resp = {"items": items}
                                            _cache_set(cache_key, resp)
                                            handler._send_json(resp)
                                            return
                                    elif isinstance(data, list):
                                        items = [{"value": m.get("slug") or m.get("value"), "label": m.get("display_name") or m.get("label") or m.get("slug")} for m in data if isinstance(m, dict) and (m.get("slug") or m.get("value"))]
                                        resp = {"items": items}
                                        _cache_set(cache_key, resp)
                                        handler._send_json(resp)
                                        return
                                except Exception:
                                    pass
                            
                            # Fallback to parsing line-by-line (like opencode models)
                            lines = [line.strip() for line in output.splitlines() if line.strip()]
                            items = [{"value": line, "label": line} for line in lines if not line.startswith("Usage:") and not line.startswith("Commands:")]
                            resp = {"items": items}
                            _cache_set(cache_key, resp)
                            handler._send_json(resp)
                            return
                        else:
                            logging.warning("CLI models command failed with code %d: %s", res.returncode, res.stderr)
                    except Exception as e:
                        logging.warning("Failed to run models_command for tool %s: %s", tool_id, e)
            
        handler._send_json({"items": []})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_cli_tools(handler: Any) -> None:
    try:
        from engine.config import get_cli_tools
        handler._send_json({"items": get_cli_tools()})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_cli_tools(handler: Any) -> None:
    try:
        body = handler._read_json()
        items = body.get("items", [])
        if not isinstance(items, list):
            handler._send_json({"error": "items must be a list"})
            return
        
        # Validate format
        validated_items = []
        for it in items:
            if not isinstance(it, dict) or not it.get("id"):
                continue
            validated_items.append({
                "id": str(it["id"]).strip().lower(),
                "name": str(it.get("name") or it["id"]).strip(),
                "default_command": str(it.get("default_command", "")).strip(),
                "models_command": str(it.get("models_command", "")).strip()
            })
            
        from engine.config import CLI_TOOLS_CONFIG
        CLI_TOOLS_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        with open(CLI_TOOLS_CONFIG, "w", encoding="utf-8") as f:
            json.dump(validated_items, f, indent=2)
            
        handler._send_json({"ok": True})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_cli_install_status(handler: Any) -> None:
    """Return install status for all known CLI tools."""
    try:
        from engine.provider_install import get_all_tools_status
        handler._send_json(get_all_tools_status())
    except Exception as e:
        handler._send_json({"items": [], "error": str(e)})


def handle_post_cli_install(handler: Any) -> None:
    """Install a specific CLI tool by tool_id."""
    try:
        body = handler._read_json()
        tool_id = str(body.get("tool_id", "")).strip().lower()
        if not tool_id:
            handler._send_json({"success": False, "error": "tool_id is required"})
            return
        from engine.provider_install import install_tool
        result = install_tool(tool_id)
        handler._send_json(result)
    except Exception as e:
        handler._send_json({"success": False, "error": str(e)})


_SKILL_DESCRIPTION_MAX_LEN = 240


def _search_skill_roots(project_root: Path) -> list[Path]:
    return [
        Path.cwd() / ".agents" / "skills",
        project_root / ".agents" / "skills",
        Path.home() / ".agents" / "skills",
    ]


def _discover_skills(search_roots: list[Path]) -> list[dict[str, Any]]:
    """Discover available skill folders from the given search paths.

    Duplicate skill names are deduplicated, keeping the first occurrence.
    """
    seen: set[str] = set()
    skills: list[dict[str, Any]] = []
    for root in search_roots:
        if not root.is_dir():
            continue
        for entry in sorted(root.iterdir()):
            if not entry.is_dir() or entry.name.startswith("."):
                continue
            name = entry.name
            if name in seen:
                continue
            seen.add(name)
            skill_md = entry / "SKILL.md"
            description = ""
            content = ""
            if skill_md.is_file():
                try:
                    text = skill_md.read_text(encoding="utf-8").strip()
                    content = text
                    if text.startswith("---"):
                        _, _, body = text.split("---", 2)
                        text = body.strip()
                    description = " ".join(text.splitlines()[:3]).strip()
                    if len(description) > _SKILL_DESCRIPTION_MAX_LEN:
                        description = description[: _SKILL_DESCRIPTION_MAX_LEN].rsplit(" ", 1)[0] + "…"
                except Exception as exc:
                    logging.warning("routes: failed to read %s: %s", skill_md, exc)
            skills.append({
                "name": name,
                "path": str(entry),
                "source": str(root),
                "description": description,
                "content": content,
            })
    return skills


def handle_get_skills(handler: Any, project_root: Path) -> None:
    """Return the union of discovered skills from CWD, project root, and home."""
    try:
        handler._send_json({"items": _discover_skills(_search_skill_roots(project_root))})
    except Exception as e:
        logging.warning("routes: handle_get_skills failed: %s", e)
        handler._send_json({"items": [], "error": str(e)})


def handle_get_agent_runs(handler: Any, manager: Any, agent_id: str, query_string: str) -> None:
    """Return the run history for a specific agent from its state.db."""
    try:
        qs = parse_qs(query_string)
        limit = int((qs.get("limit") or ["30"])[0])
        limit = max(1, min(limit, 200))

        # Find the agent's db path directly without scanning all databases
        db_path = manager.get_agent_db_path(agent_id)

        if not db_path or not db_path.exists():
            handler._send_json({"items": [], "agent_id": agent_id, "db_found": False})
            return

        with sqlite3.connect(str(db_path)) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                """
                SELECT task_identifier, provider, status, summary, error_text,
                       started_at, finished_at,
                       ROUND((julianday(finished_at) - julianday(started_at)) * 86400, 1) AS duration_s
                FROM runs
                WHERE agent_id = ?
                ORDER BY id DESC LIMIT ?
                """,
                (agent_id, limit),
            ).fetchall()

        handler._send_json({
            "items": [dict(r) for r in rows],
            "agent_id": agent_id,
            "db_found": True,
        })
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_get_agent_task_preview(handler: Any, control_plane: Any, agent_id: str) -> None:
    """Fetch live tasks from the agent's configured task source for preview.

    Supports: local (todo/ folder listing), github (open issues via API).
    Returns a lightweight summary list without mutating any state.
    """
    try:
        agents = control_plane.list_agents()
        agent = next((a for a in agents if a.get("id") == agent_id), None)
        if not agent:
            handler._send_json({"error": f"Agent '{agent_id}' not found"})
            return

        task_source = agent.get("task_source") or {}
        source_type = (task_source.get("type") or "local").lower()

        if source_type == "local":
            base_path = task_source.get("path") or f"data/agents/{agent_id}/tasks"
            base = Path(base_path)
            if not base.is_absolute():
                base = control_plane.project_root / base

            buckets = {}
            for bucket in ("todo", "in-progress", "done", "blocked"):
                bucket_dir = base / bucket
                items = []
                if bucket_dir.exists():
                    for f in sorted(bucket_dir.glob("*.md")):
                        try:
                            content = f.read_text(encoding="utf-8", errors="replace")
                        except Exception as exc:
                            logging.warning("handle_get_agent_tasks: failed to read %s: %s", f, exc)
                            content = ""
                        # Extract title from frontmatter or filename
                        title = f.stem
                        for line in content.splitlines()[:10]:
                            if line.lower().startswith("title:"):
                                title = line.split(":", 1)[1].strip()
                                break
                        items.append({
                            "id": f.stem,
                            "title": title,
                            "state": bucket,
                            "size_bytes": f.stat().st_size,
                        })
                buckets[bucket] = items

            all_tasks = (
                [{"bucket": b, **t} for b, tasks in buckets.items() for t in tasks]
            )
            handler._send_json({
                "source": "local",
                "agent_id": agent_id,
                "path": str(base),
                "buckets": buckets,
                "total": len(all_tasks),
            })
        else:
            handler._send_json({
                "source": source_type,
                "agent_id": agent_id,
                "items": [],
                "total": 0,
                "note": f"Task source type '{source_type}' preview not supported yet.",
            })
    except Exception as e:
        handler._send_json({"error": str(e)})


# --- POST handlers ---


def handle_post_agent_action(handler: Any, manager: Any, path: str) -> None:
    aid = path.split("/")[-2]
    body = handler._read_json()
    handler._send_json(manager.perform_action(aid, body.get("action"), body))


def handle_post_duplicate_agent(handler: Any, control_plane: Any, manager: Any, path: str) -> None:
    try:
        aid = path.split("/")[-2]
        body = handler._read_json() if handler.headers.get("Content-Length") else {}
        new_id = body.get("new_id")
        handler._send_json(control_plane.duplicate_agent(aid, new_id=new_id))
        manager.reload_config()
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_create_agent(handler: Any, control_plane: Any, manager: Any) -> None:
    try:
        body = handler._read_json()
        agent = control_plane.upsert_agent(body)
        manager.reload_config()
        fresh = control_plane.find_agent(agent.get("id", ""))
        handler._send_json({"ok": True, "agent": fresh or agent})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_set_prompt(handler: Any, control_plane: Any, path: str) -> None:
    try:
        aid = path.split("/")[-2]
        body = handler._read_json()
        updated = control_plane.set_prompt(aid, body.get("prompt", ""))
        handler._send_json({"ok": True, **updated})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_set_agent_docs(handler: Any, control_plane: Any, path: str) -> None:
    try:
        aid = path.split("/")[-2]
        body = handler._read_json()
        handler._send_json(control_plane.set_agent_docs(aid, body.get("docs", "")))
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_import_legacy(handler: Any, control_plane: Any, manager: Any, project_root: Path) -> None:
    try:
        body = handler._read_json()
        include = body.get("include")
        if include is not None and not isinstance(include, list):
            raise ValueError("include must be a list of folder names")
        from engine.legacy_import import import_legacy_folders
        result = import_legacy_folders(control_plane, project_root, include=include)
        manager.reload_config()
        handler._send_json(result)
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_settings(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
        handler._send_json({"ok": True, **control_plane.set_settings(body.get("items", body))})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_secrets(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
        handler._send_json({"ok": True, **control_plane.set_secrets(body.get("items", body))})
    except Exception as e:
        handler._send_json({"error": str(e)})


_test_notification_lock = threading.Lock()

def handle_post_test_notification(handler: Any, control_plane: Any) -> None:
    with _test_notification_lock:
        old_token = os.environ.get("TELEGRAM_BOT_TOKEN")
        old_chat = os.environ.get("TELEGRAM_CHAT_ID")
        try:
            body = handler._read_json()
            settings = control_plane.get_settings().get("items", {})
            secrets = control_plane.get_secrets(reveal=True).get("items", {})
            token = body.get("TELEGRAM_BOT_TOKEN") or secrets.get("TELEGRAM_BOT_TOKEN") or settings.get("TELEGRAM_BOT_TOKEN")
            chat = body.get("TELEGRAM_CHAT_ID") or secrets.get("TELEGRAM_CHAT_ID") or settings.get("TELEGRAM_CHAT_ID")
            if token:
                os.environ["TELEGRAM_BOT_TOKEN"] = token
            if chat:
                os.environ["TELEGRAM_CHAT_ID"] = chat
            from engine.notifications import send_telegram_message
            send_telegram_message(body.get("message") or "Agent Control notification test")
            handler._send_json({"ok": True})
        except Exception as e:
            handler._send_json({"error": str(e)})
        finally:
            if old_token is None:
                os.environ.pop("TELEGRAM_BOT_TOKEN", None)
            else:
                os.environ["TELEGRAM_BOT_TOKEN"] = old_token
            if old_chat is None:
                os.environ.pop("TELEGRAM_CHAT_ID", None)
            else:
                os.environ["TELEGRAM_CHAT_ID"] = old_chat


def handle_post_improve_prompt(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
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
        payload = json.dumps({
            "model": model,
            "messages": [
                {"role": "system", "content": instruction},
                {"role": "user", "content": prompt_text},
            ],
        }).encode("utf-8")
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
        content = ((((data.get("choices") or [{}])[0]).get("message") or {}).get("content") or "").strip()
        handler._send_json({"ok": True, "improved_prompt": content, "model": model})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_test_provider(handler: Any, control_plane: Any, agent_id: str) -> None:
    """Run a one-shot provider test with a minimal echo prompt and return stdout/stderr/exit code."""

    try:
        agents = control_plane.list_agents()
        agent = next((a for a in agents if a.get("id") == agent_id), None)
        if not agent:
            handler._send_json({"error": f"Agent '{agent_id}' not found"})
            return

        runtime_env = agent.get("runtime", {}).get("env", {})
        command_template = (runtime_env.get("AGENT_CLI_COMMAND") or agent.get("cli_command", "")).strip()
        if not command_template:
            # Build default from cli_tool
            from engine.control_plane import _default_cli_command
            cli_tool = runtime_env.get("AGENT_CLI_TOOL") or agent.get("cli_tool", "codex")
            command_template = _default_cli_command(
                cli_tool,
                agent.get("model", ""),
                agent.get("cli_binary_path", ""),
            )

        if not command_template or "{prompt_file}" not in command_template:
            handler._send_json({"error": "CLI command is missing or does not contain {prompt_file}"})
            return

        test_prompt = (
            "# Provider Validation Test\n\n"
            "This is a one-shot validation run by Agent Control.\n"
            "Please reply with exactly: `PROVIDER_OK`\n"
            "Do not perform any other actions.\n"
        )

        with tempfile.NamedTemporaryFile(mode="w", suffix=".md", delete=False, encoding="utf-8") as tmp:
            tmp.write(test_prompt)
            prompt_file = tmp.name

        try:
            env = os.environ.copy()
            extra_paths: list[str] = []
            for tool in ("codex", "opencode", "claude", "gemini", "copilot"):
                resolved = shutil.which(tool)
                if resolved:
                    extra_paths.append(str(os.path.dirname(resolved)))
            extra_paths.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])
            path_entries = list(dict.fromkeys([p for p in extra_paths + [env.get("PATH", "")] if p]))
            env["PATH"] = os.pathsep.join(path_entries)

            model_value = (agent.get("model") or "").strip()
            model_arg_value = f"-m {shlex.quote(model_value)}" if model_value else ""

            command = command_template.replace("{prompt_file}", shlex.quote(prompt_file))
            command = command.replace("{model_arg}", model_arg_value)
            command = command.replace("{model}", shlex.quote(model_value))
            if not model_value:
                command = re.sub(r"(\s)--model\s+(?=(--|$))", " ", command)
                command = re.sub(r"(\s)-m\s+(?=(--|$))", " ", command)
            command = re.sub(r"\s{2,}", " ").strip()

            if platform.system() == "Windows":
                command = command.replace("/bin/cat ", "type ")
                command = command.replace("cat ", "type ")

            raw_timeout = agent.get("timeout_seconds")
            timeout = int(raw_timeout) if raw_timeout is not None and int(raw_timeout) > 0 else 120
            working_dir = agent.get("runtime", {}).get("working_dir", ".") or "."

            start = time.perf_counter()
            proc = subprocess.Popen(
                _shell_command(command),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                env=env,
                cwd=working_dir,
                start_new_session=platform.system() != "Windows",
            )
            try:
                stdout_raw, stderr_raw = proc.communicate(timeout=timeout)
            except subprocess.TimeoutExpired:
                _kill_process_platform(proc)
                stdout_raw, stderr_raw = proc.communicate()
                elapsed = time.perf_counter() - start
                handler._send_json({
                    "ok": False,
                    "exit_code": -1,
                    "elapsed_s": round(elapsed, 2),
                    "stdout": stdout_raw or "",
                    "stderr": stderr_raw or "",
                    "error": f"Timed out after {timeout}s",
                })
                return
            elapsed = time.perf_counter() - start

            handler._send_json({
                "ok": proc.returncode == 0,
                "exit_code": proc.returncode,
                "elapsed_s": round(elapsed, 2),
                "stdout": (stdout_raw or "").strip(),
                "stderr": (stderr_raw or "").strip(),
                "command": command,
            })
        finally:
            try:
                Path(prompt_file).unlink(missing_ok=True)
            except Exception as exc:
                logging.warning("routes: temp file cleanup failed: %s", exc)
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_git_clone_sync(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
        agent_id = str(body.get("agent_id") or "").strip()
        repo = str(body.get("repo") or "").strip()
        branch = str(body.get("branch") or "main").strip()
        target_dir = str(body.get("target_dir") or "").strip()

        if not agent_id:
            raise ValueError("agent_id is required")
        if not repo:
            raise ValueError("repo (repository URL) is required")

        # Default workspace target directory
        if not target_dir:
            target_dir = f"data/agents/{agent_id}/workspace"

        # Make absolute if relative
        target_path = Path(target_dir)
        if not target_path.is_absolute():
            target_path = control_plane.project_root / target_path
        target_resolved = target_path.resolve()
        project_resolved = control_plane.project_root.resolve()
        if not str(target_resolved).startswith(str(project_resolved)):
            raise ValueError("target_dir must be within the project root")

        from engine.git_utils import clone_and_checkout_repo
        result = clone_and_checkout_repo(repo, branch, str(target_path))
        # Keep relative path in resolved_path if target_dir was relative, to look nice in UI
        if not Path(target_dir).is_absolute():
            try:
                rel = Path(result.get("resolved_path", "")).relative_to(control_plane.project_root)
                result["resolved_path"] = str(rel)
            except Exception:
                logging.warning("Failed to resolve relative path for cloned repo: %s", result.get("resolved_path", ""))
        handler._send_json(result)
    except Exception as e:
        handler._send_json({"ok": False, "error": str(e)})


def _get_registered_projects(control_plane: Any) -> list[dict[str, Any]]:
    with control_plane._conn() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = 'git_projects'").fetchone()
        if row:
            try:
                return json.loads(row[0])
            except Exception as exc:
                logging.warning("routes: failed to parse git_projects JSON: %s", exc)
    return []


def _save_registered_projects(control_plane: Any, projects: list[dict[str, Any]]) -> None:
    val = json.dumps(projects, ensure_ascii=False)
    with control_plane._conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value, updated_at) VALUES('git_projects', ?, CURRENT_TIMESTAMP)",
            (val,)
        )


def handle_get_git_projects(handler: Any, control_plane: Any) -> None:
    try:
        from engine.git_utils import current_branch, get_remote_url
        projects = _get_registered_projects(control_plane)
        valid_projects = []
        updated = False
        for p in projects:
            path_str = p.get("path")
            if not path_str:
                continue
            path = Path(path_str)
            if path.exists() and path.is_dir() and (path / ".git").exists():
                repo = get_remote_url(path_str)
                branch = current_branch(path_str)
                valid_projects.append({
                    "name": p.get("name") or path.name,
                    "repo": repo,
                    "branch": branch,
                    "path": path_str
                })
            else:
                updated = True
        
        if updated:
            _save_registered_projects(control_plane, valid_projects)
            
        handler._send_json({"ok": True, "projects": valid_projects})
    except Exception as e:
        handler._send_json({"ok": False, "error": str(e)})


def handle_post_git_project(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
        repo = str(body.get("repo") or "").strip()
        branch = str(body.get("branch") or "main").strip()
        path_str = str(body.get("path") or "").strip()

        if not repo:
            raise ValueError("repo (repository URL) is required")
        if not path_str:
            raise ValueError("path (destination folder) is required")
        
        target_path = Path(path_str).expanduser()
        if not target_path.is_absolute():
            target_path = control_plane.project_root / target_path
        target_resolved = target_path.resolve()
        project_resolved = control_plane.project_root.resolve()
        if not str(target_resolved).startswith(str(project_resolved)):
            raise ValueError("path must be within the project root")

        from engine.git_utils import clone_and_checkout_repo
        result = clone_and_checkout_repo(repo, branch, str(target_path))
        
        if result.get("ok"):
            resolved = result.get("resolved_path", "")
            projects = _get_registered_projects(control_plane)
            projects = [p for p in projects if p.get("path") != resolved]
            projects.append({
                "name": Path(resolved).name,
                "repo": repo,
                "branch": branch,
                "path": resolved
            })
            _save_registered_projects(control_plane, projects)
            result["resolved_path"] = resolved
        
        handler._send_json(result)
    except Exception as e:
        handler._send_json({"ok": False, "error": str(e)})


def handle_delete_git_project(handler: Any, control_plane: Any, query: str) -> None:
    try:
        qs = parse_qs(query)
        path_str = qs.get("path", [None])[0]
        if not path_str:
            raise ValueError("path parameter is required")

        projects = _get_registered_projects(control_plane)
        target = None
        for p in projects:
            if p.get("path") == path_str:
                target = p
                break
                
        if not target:
            raise ValueError(f"Project path '{path_str}' is not registered")

        resolved = Path(path_str).resolve()
        if not str(resolved).startswith(str(control_plane.project_root)):
            raise ValueError(f"Project path '{path_str}' is outside project root")
        if resolved.exists() and resolved.is_dir():
            shutil.rmtree(resolved)

        projects = [p for p in projects if p.get("path") != path_str]
        _save_registered_projects(control_plane, projects)
        
        handler._send_json({"ok": True})
    except Exception as e:
        handler._send_json({"ok": False, "error": str(e)})




# --- PUT handlers ---

def handle_put_update_agent(handler: Any, control_plane: Any, manager: Any, path: str) -> None:
    try:
        aid = path.split("/")[-1]
        body = handler._read_json()
        new_id = body.get("id")
        if new_id and new_id != aid:
            control_plane.rename_agent(aid, new_id)
            agent = control_plane.upsert_agent(body)
        else:
            body["id"] = aid
            agent = control_plane.upsert_agent(body)
        manager.reload_config()

        # Rewrite launchd plist if it exists or if launchd mode is set
        try:
            from engine.config import load_agent_config
            cfg = load_agent_config(agent.get("id") or aid, str(control_plane.registry_path))
            if cfg.plist_path:
                plist_path = Path(cfg.plist_path).expanduser()
                if plist_path.parent.exists():  # e.g. ~/Library/LaunchAgents exists
                    from engine.launchd import write_plist
                    from engine.plist import render_plist
                    
                    # Check if the service was already running
                    running_labels = manager._label_running_map()
                    was_running = bool(running_labels.get(cfg.launchd_label, False))
                    
                    # Update plist on disk
                    write_plist(cfg.plist_path, render_plist(cfg))
                    
                    if was_running:
                        from engine.launchd import bootout, bootstrap
                        bootout(cfg.launchd_label)
                        bootstrap(cfg.plist_path, cfg.launchd_label)
        except Exception as plist_err:
            logging.warning("Failed to update plist on agent save for %s: %s", aid, plist_err)

        handler._send_json({"ok": True, "agent": agent})
    except Exception as e:
        handler._send_json({"error": str(e)})


# --- DELETE handlers ---

def handle_delete_agent(handler: Any, control_plane: Any, manager: Any, path: str) -> None:
    try:
        aid = path.split("/")[-1]
        removed = control_plane.delete_agent(aid)
        manager.reload_config()
        handler._send_json({"ok": True, "agent": removed})
    except Exception as e:
        handler._send_json({"error": str(e)})


# --- HOOK CRUD HANDLERS ---

def handle_get_hooks(handler: Any, control_plane: Any, query_string: str) -> None:
    try:
        qs = parse_qs(query_string)
        agent_id = qs.get("agent_id", [None])[0]
        handler._send_json({"items": control_plane.list_hooks(agent_id)})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_post_hooks(handler: Any, control_plane: Any) -> None:
    try:
        body = handler._read_json()
        result = control_plane.upsert_hook(body)
        handler._send_json({"ok": True, "hook": result})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_put_hook(handler: Any, control_plane: Any, path: str) -> None:
    try:
        hook_id = path.split("/")[-1]
        body = handler._read_json()
        body["id"] = hook_id
        result = control_plane.upsert_hook(body)
        handler._send_json({"ok": True, "hook": result})
    except Exception as e:
        handler._send_json({"error": str(e)})


def handle_delete_hook(handler: Any, control_plane: Any, path: str) -> None:
    try:
        hook_id = path.split("/")[-1]
        control_plane.delete_hook(hook_id)
        handler._send_json({"ok": True})
    except Exception as e:
        handler._send_json({"error": str(e)})


# --- GITHUB OAUTH HANDLERS ---

def handle_github_login(handler: Any, control_plane: Any) -> None:
    state = _secrets_mod.token_urlsafe(32)

    client_id = os.environ.get("GITHUB_CLIENT_ID", "")
    if not client_id:
        secrets = control_plane.get_secrets(reveal=True).get("items") or {}
        client_id = secrets.get("GITHUB_CLIENT_ID", "")

    if not client_id:
        handler.send_error(500, "GITHUB_CLIENT_ID is not configured in environment or secrets.")
        return

    # Store state in memory (survives even if cookie is blocked)
    _register_oauth_state(state)

    params = {
        "client_id": client_id,
        "scope": "read:user user:email",
        "state": state
    }
    url = "https://github.com/login/oauth/authorize?" + urlencode(params)

    handler.send_response(302)
    handler.send_header("Location", url)
    # Cookie as secondary verification (HttpOnly, 600s TTL)
    handler.send_header("Set-Cookie", f"github_oauth_state={state}; Path=/; HttpOnly; Max-Age=600; SameSite=Lax")
    handler.end_headers()


def handle_github_callback(handler: Any, control_plane: Any, parsed: Any) -> None:
    import base64

    qs = parse_qs(parsed.query)
    code = qs.get("code", [None])[0]
    state = qs.get("state", [None])[0]

    if not state:
        handler.send_error(400, "CSRF verification failed: Missing state parameter.")
        return

    # Primary check: in-memory state store (works even after server restart if flow is fast)
    state_valid = _consume_oauth_state(state)

    # Fallback: cookie-based verification
    if not state_valid:
        cookie_header = handler.headers.get("Cookie", "")
        expected_state = ""
        if cookie_header:
            from http.cookies import SimpleCookie
            try:
                cookie = SimpleCookie()
                cookie.load(cookie_header)
                if "github_oauth_state" in cookie:
                    expected_state = cookie["github_oauth_state"].value
            except Exception:
                logging.warning("OAuth: failed to parse cookie header", exc_info=True)
        state_valid = bool(expected_state and state == expected_state)

    if not state_valid:
        handler.send_error(400, "CSRF verification failed: State mismatch or expired. Please try logging in again.")
        return

    client_id = os.environ.get("GITHUB_CLIENT_ID", "")
    client_secret = os.environ.get("GITHUB_CLIENT_SECRET", "")
    if not client_id or not client_secret:
        secrets = control_plane.get_secrets(reveal=True).get("items") or {}
        settings = control_plane.get_settings().get("items") or {}
        if not client_id:
            client_id = secrets.get("GITHUB_CLIENT_ID") or settings.get("GITHUB_CLIENT_ID") or ""
        if not client_secret:
            client_secret = secrets.get("GITHUB_CLIENT_SECRET") or settings.get("GITHUB_CLIENT_SECRET") or ""

    if not client_id or not client_secret:
        handler.send_error(500, "GitHub OAuth credentials are not fully configured.")
        return

    token_url = "https://github.com/login/oauth/access_token"
    token_params = {
        "client_id": client_id,
        "client_secret": client_secret,
        "code": code,
        "state": state
    }
    data = urlencode(token_params).encode("utf-8")

    req = urllib.request.Request(
        token_url,
        data=data,
        headers={"Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST"
    )

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            token_data = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        handler.send_error(502, f"Failed to connect to GitHub token endpoint: {e}")
        return

    access_token = token_data.get("access_token")
    if not access_token:
        handler.send_error(400, f"GitHub authentication failed: {token_data.get('error_description', 'No access token returned')}")
        return

    user_url = "https://api.github.com/user"
    req_user = urllib.request.Request(
        user_url,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "Agent-Control-Server"
        },
        method="GET"
    )

    try:
        with urllib.request.urlopen(req_user, timeout=15) as resp:
            user_data = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        handler.send_error(502, f"Failed to fetch GitHub user details: {e}")
        return

    user_profile = {
        "login": user_data.get("login"),
        "name": user_data.get("name") or user_data.get("login"),
        "avatar": user_data.get("avatar_url"),
        "access_token": access_token
    }
    user_json = json.dumps(user_profile, ensure_ascii=False)
    cookie_val = base64.b64encode(user_json.encode("utf-8")).decode("utf-8")

    handler.send_response(302)
    handler.send_header("Location", "/")
    handler.send_header("Set-Cookie", "github_oauth_state=; Path=/; HttpOnly; Max-Age=0")
    handler.send_header("Set-Cookie", f"github_user={cookie_val}; Path=/; Max-Age=86400; SameSite=Lax")
    handler.end_headers()


def handle_github_logout(handler: Any) -> None:
    handler.send_response(302)
    handler.send_header("Location", "/")
    handler.send_header("Set-Cookie", "github_user=; Path=/; Max-Age=0; SameSite=Lax")
    handler.end_headers()


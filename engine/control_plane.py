from __future__ import annotations

import json
import logging
import os
import platform
import re
import sqlite3
import shutil
from pathlib import Path
from typing import Any

SUPPORTED_TASK_SOURCES = {"local", "none"}
SUPPORTED_PROVIDERS = {"cli", "claude", "noop"}


def _common_cli_dirs() -> list[str]:
    dirs: list[str] = []
    home = Path.home()
    for p in sorted(home.glob(".nvm/versions/node/*/bin")):
        if p.exists() and p.is_dir():
            dirs.append(str(p))
    for p in (
        home / ".local" / "bin",
        home / "bin",
        Path("/opt/homebrew/bin"),
        Path("/usr/local/bin"),
        Path("/usr/bin"),
        Path("/bin"),
    ):
        if p.exists() and p.is_dir():
            dirs.append(str(p))
    return list(dict.fromkeys(dirs))


def _resolve_cli_binary(cli_tool: str) -> str:
    tool = cli_tool.strip().lower()
    if not tool:
        return "codex"

    from engine.config import get_cli_tools
    tools = get_cli_tools()
    known_tools = [t.get("id", "") for t in tools]

    # Check direct name
    resolved = shutil.which(tool)
    if resolved:
        return resolved

    # Check known tools
    for candidate in known_tools:
        if candidate:
            resolved = shutil.which(candidate)
            if resolved:
                return resolved

    # Fallback paths
    for base in _common_cli_dirs():
        resolved = Path(base) / tool
        if resolved.exists():
            return str(resolved)
        for candidate in known_tools:
            if candidate:
                resolved = Path(base) / candidate
                if resolved.exists():
                    return str(resolved)

    # Auto-install if not found — try the primary candidate first, then the exact tool name
    from engine.provider_install import ensure_tool
    auto_target = tool if tool in known_tools else (known_tools[0] if known_tools else tool)
    if ensure_tool(auto_target):
        resolved = shutil.which(auto_target)
        if resolved:
            return resolved
        for base in _common_cli_dirs():
            resolved = Path(base) / auto_target
            if resolved.exists():
                return str(resolved)

    return tool


def _default_cli_command(cli_tool: str, model: str = "", cli_binary_path: str = "") -> str:
    from engine.config import get_cli_tools
    tools = get_cli_tools()
    binary = cli_binary_path.strip() if cli_binary_path.strip() else _resolve_cli_binary(cli_tool)
    
    for t in tools:
        if t.get("id") == cli_tool:
            cmd = t.get("default_command", "")
            if cmd:
                # Replace the executable name at start with the resolved binary if we want,
                # but our config explicitly uses `cat "{prompt_file}" | ...`
                # Let's replace the bare command name if it starts with it:
                if cmd.startswith(cli_tool + " "):
                    cmd = f'"{binary}" ' + cmd[len(cli_tool)+1:]
                elif f'| {cli_tool} ' in cmd:
                    cmd = cmd.replace(f'| {cli_tool} ', f'| "{binary}" ')
                elif f'| opencode run' in cmd and cli_tool == "opencode":
                    cmd = cmd.replace(f'| opencode run', f'| "{binary}" run')
                return cmd

    # Ultimate fallback
    return (
        f'/bin/cat "{{prompt_file}}" | "{binary}" exec {{model_arg}} '
        f'--sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox '
        f'-'
    )


class ControlPlane:
    def __init__(self, registry_path: Path, project_root: Path) -> None:
        self.registry_path = registry_path
        self.project_root = project_root
        self.prompts_dir = project_root / "engine" / "prompts"
        self.prompts_dir.mkdir(parents=True, exist_ok=True)
        self.data_dir = project_root / "engine" / "data"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "agentctrl.db"
        self._init_db()
        self._migrate_from_registry_if_needed()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agents (
                    id TEXT PRIMARY KEY,
                    config_json TEXT NOT NULL,
                    prompt TEXT NOT NULL DEFAULT '',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS secrets (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS hooks (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    trigger TEXT NOT NULL DEFAULT 'pre',
                    hook_type TEXT NOT NULL DEFAULT 'command',
                    command TEXT NOT NULL DEFAULT '',
                    url TEXT NOT NULL DEFAULT '',
                    headers_json TEXT NOT NULL DEFAULT '{}',
                    timeout INTEGER NOT NULL DEFAULT 30,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    abort_on_fail INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.commit()

    def _load_registry(self) -> dict[str, Any]:
        if not self.registry_path.exists():
            return {"version": "1.0", "shared": {}, "agents": []}
        with open(self.registry_path, encoding="utf-8") as f:
            return json.load(f)

    def _save_registry(self, data: dict[str, Any]) -> None:
        with open(self.registry_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    def _slug(self, value: str) -> str:
        s = value.strip().lower()
        s = re.sub(r"[^a-z0-9._-]+", "-", s)
        s = re.sub(r"-+", "-", s).strip("-")
        return s or "agent"

    def _prompt_path(self, agent_id: str) -> Path:
        return self.prompts_dir / f"{self._slug(agent_id)}.md"

    def _migrate_from_registry_if_needed(self) -> None:
        with self._conn() as conn:
            row = conn.execute("SELECT value FROM meta WHERE key='migrated_from_registry'").fetchone()
            already = row and row["value"] == "1"
            existing = conn.execute("SELECT COUNT(*) AS c FROM agents").fetchone()["c"]
            if already or existing > 0:
                return

            data = self._load_registry()
            for a in data.get("agents", []):
                aid = self._slug(str(a.get("id", "agent")))
                prompt = ""
                p = self._prompt_path(aid)
                if p.exists():
                    prompt = p.read_text(encoding="utf-8")
                elif isinstance(a.get("instruction"), str):
                    prompt = a.get("instruction", "")
                conn.execute(
                    "INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
                    (aid, json.dumps(a, ensure_ascii=False), prompt),
                )
            conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES('migrated_from_registry', '1')")
            conn.commit()

        self._sync_registry_from_db()

    def _sync_registry_from_db(self) -> None:
        agents = self.list_agents()
        data = self._load_registry()
        data["agents"] = agents
        if "shared" not in data:
            data["shared"] = {}
        self._save_registry(data)

    def list_agents(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("SELECT config_json FROM agents ORDER BY id").fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            out.append(json.loads(r["config_json"]))
        return out

    def find_agent(self, agent_id: str) -> dict[str, Any] | None:
        return self._find(agent_id)

    def _find(self, agent_id: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            row = conn.execute("SELECT config_json FROM agents WHERE lower(id)=lower(?)", (agent_id,)).fetchone()
        if not row:
            return None
        return json.loads(row["config_json"])

    def _default_agent(self, agent_id: str) -> dict[str, Any]:
        aid = self._slug(agent_id)
        return {
            "id": aid,
            "role": aid.title(),
            "emoji": "🤖",
            "color": "#6366f1",
            "enabled": True,
            "type": "developer",
            "provider": "cli",
            "model": "",
            "instruction": "",
            "timeout_seconds": 1200,
            "max_tasks_per_cycle": 1,
            "cooldown_minutes_on_failure": 20,
            "skills": [],
            "task_source": {},
            "states": {},
            "runtime": {
                "type": "python",
                "working_dir": ".",
                "run_without_tasks": False,
                "lock": f"data/agents/{aid}/.run.lock",
                "log": f"data/agents/{aid}/{aid}.log",
                "db": f"data/agents/{aid}/state.db",
                "runner_path": "runner.py",
                "python_bin": "/usr/bin/python3",
                "plist": f"~/Library/LaunchAgents/com.agentctrl.{aid}.plist" if platform.system() == "Darwin" else f"data/agents/{aid}/service.{aid}.json",
            },
            "git_config": {"repo": "", "branch": "main", "target_dir": ""},
            "rooms": {"working": "Workspace", "idle": "Lobby", "waiting": "Queue"},
            "launchd": {"label_prefix": "com.agentctrl", "mode": "daemon", "keep_alive": True},
        }

    def _apply_provider(self, agent: dict[str, Any], payload: dict[str, Any]) -> None:
        provider = (payload.get("provider") or agent.get("provider") or "cli").strip().lower()
        cli_tool = (payload.get("cli_tool") or "").strip().lower()

        if provider == "cli":
            if cli_tool:
                from engine.config import get_cli_tools
                tools = get_cli_tools()
                known_ids = {t.get("id") for t in tools if t.get("id")}
                if cli_tool not in known_ids:
                    raise ValueError(f"cli_tool must be one of {sorted(known_ids)}")
            command = payload.get("cli_command")
            cli_binary_path = str(payload.get("cli_binary_path", "")).strip()
            if not command:
                model = (payload.get("model") or "").strip()
                command = _default_cli_command(cli_tool or "codex", model, cli_binary_path)
            if "{prompt_file}" not in str(command):
                raise ValueError("cli_command must include {prompt_file}")
            agent["cli_binary_path"] = cli_binary_path
            agent["provider"] = "cli"
            agent["runtime"] = agent.get("runtime", {})
            agent["runtime"].setdefault("env", {})
            agent["runtime"]["env"].update({
                "AGENT_CLI_COMMAND": command,
                "PROVIDER_TYPE": "cli",
                # Keep CLI runs non-interactive for unattended agent loops.
                "CI": "1",
                "GIT_TERMINAL_PROMPT": "0",
                "GH_PROMPT_DISABLED": "1",
            })
            if cli_tool:
                agent["runtime"]["env"]["AGENT_CLI_TOOL"] = cli_tool
            model_val = payload.get("model")
            if model_val is not None:
                agent["model"] = str(model_val)
                agent["runtime"]["env"]["AGENT_MODEL"] = str(model_val)
                agent["runtime"]["env"]["PROVIDER_MODEL"] = str(model_val)
        elif provider in {"claude", "noop"}:
            agent["provider"] = provider
            agent.pop("cli_binary_path", None)
            agent.setdefault("runtime", {}).setdefault("env", {})["PROVIDER_TYPE"] = provider
            model = payload.get("model")
            if model is not None:
                agent["model"] = str(model)
                agent["runtime"]["env"]["PROVIDER_MODEL"] = str(model)
        else:
            raise ValueError(f"provider must be one of {sorted(SUPPORTED_PROVIDERS)}")

    def upsert_agent(self, payload: dict[str, Any]) -> dict[str, Any]:
        raw_id = str(payload.get("id") or "").strip()
        if not raw_id:
            raise ValueError("id is required")
        aid = self._slug(raw_id)
        current = self._find(aid) or self._default_agent(aid)

        role = str(payload.get("role") or current.get("role") or aid.title()).strip()
        current["id"] = aid
        current["role"] = role
        if "emoji" in payload:
            current["emoji"] = str(payload.get("emoji") or "🤖")
        if "color" in payload:
            current["color"] = str(payload.get("color") or "#6366f1")
        if "enabled" in payload:
            current["enabled"] = bool(payload.get("enabled"))
        if "type" in payload:
            current["type"] = str(payload.get("type") or current.get("type") or "developer")
        if "model" in payload:
            current["model"] = str(payload.get("model") or "")
        if "instruction" in payload:
            current["instruction"] = str(payload.get("instruction") or "")
        elif "prompt" in payload:
            current["instruction"] = str(payload.get("prompt") or "")
        for key in ("timeout_seconds", "max_tasks_per_cycle", "cooldown_minutes_on_failure", "start_interval_seconds"):
            if key in payload:
                current[key] = int(payload.get(key) or current.get(key) or 0)
        if "skills" in payload and isinstance(payload["skills"], list):
            current["skills"] = payload["skills"]

        runtime = current.get("runtime") if isinstance(current.get("runtime"), dict) else {}
        runtime = dict(runtime)
        default_runtime = self._default_agent(aid)["runtime"]
        for k, v in default_runtime.items():
            runtime.setdefault(k, v)
        if "runtime" in payload and isinstance(payload["runtime"], dict):
            for k, v in payload["runtime"].items():
                runtime[k] = v
        current["runtime"] = runtime
        # Keep git execution repo aligned with selected working directory unless explicitly overridden.
        runtime_env = current["runtime"].get("env")
        if not isinstance(runtime_env, dict):
            runtime_env = {}
            current["runtime"]["env"] = runtime_env
        # Ensure TARGET_REPO_DIR stays in sync with working_dir unless explicitly overridden in payload
        working_dir = str(current["runtime"].get("working_dir") or ".").strip()
        payload_runtime = payload.get("runtime", {}) if isinstance(payload.get("runtime"), dict) else {}
        payload_env = payload_runtime.get("env", {}) if isinstance(payload_runtime, dict) else {}
        
        if "TARGET_REPO_DIR" not in payload_env:
            runtime_env["TARGET_REPO_DIR"] = working_dir
        elif not str(runtime_env.get("TARGET_REPO_DIR", "")).strip():
            runtime_env["TARGET_REPO_DIR"] = working_dir

        task_source = current.get("task_source") if isinstance(current.get("task_source"), dict) else {}
        task_source = dict(task_source)
        if "task_source" in payload and isinstance(payload["task_source"], dict):
            task_source.update(payload["task_source"])
        ttype = str(task_source.get("type", "local")).lower()
        if ttype not in SUPPORTED_TASK_SOURCES:
            raise ValueError(f"task_source.type must be one of {sorted(SUPPORTED_TASK_SOURCES)}")
        task_source["type"] = ttype
        current["task_source"] = task_source

        states = current.get("states") if isinstance(current.get("states"), dict) else {}
        states = dict(states)
        if "states" in payload and isinstance(payload["states"], dict):
            states.update(payload["states"])
        current["states"] = states

        rooms = current.get("rooms") if isinstance(current.get("rooms"), dict) else {}
        rooms = dict(rooms)
        if "rooms" in payload and isinstance(payload["rooms"], dict):
            rooms.update(payload["rooms"])
        current["rooms"] = rooms

        launchd = current.get("launchd") if isinstance(current.get("launchd"), dict) else {}
        launchd = dict(launchd)
        if "launchd" in payload and isinstance(payload["launchd"], dict):
            launchd.update(payload["launchd"])
        current["launchd"] = launchd

        # Validate cron expression when mode is cron
        if launchd.get("mode") == "cron":
            from engine.cron import validate as _validate_cron
            err = _validate_cron(launchd.get("cron_expression", ""))
            if err:
                raise ValueError(f"cron_expression: {err}")

        git_config = current.get("git_config") if isinstance(current.get("git_config"), dict) else {}
        git_config = dict(git_config)
        default_git = self._default_agent(aid).get("git_config") or {}
        for k, v in default_git.items():
            git_config.setdefault(k, v)
        if "git_config" in payload and isinstance(payload["git_config"], dict):
            for k, v in payload["git_config"].items():
                git_config[k] = v
        current["git_config"] = git_config

        # Automatic clone/checkout on agent save if working_dir is '[Clone from Git...]', empty, or '.'
        working_dir = str(runtime.get("working_dir") or "").strip()
        repo_url = str(git_config.get("repo") or "").strip()
        if repo_url and (working_dir == "[Clone from Git...]" or not working_dir or working_dir == "."):
            target_dir = str(git_config.get("target_dir") or "").strip()
            if not target_dir:
                target_dir = f"data/agents/{aid}/workspace"

            target_path = Path(target_dir)
            if not target_path.is_absolute():
                target_path = self.project_root / target_path
            target_resolved = target_path.resolve()
            project_resolved = self.project_root.resolve()
            if not str(target_resolved).startswith(str(project_resolved)):
                raise ValueError("target_dir must be within the project root")

            from engine.git_utils import clone_and_checkout_repo
            logging.info("[git] Auto-cloning repository on save: %s to %s", repo_url, target_dir)
            result = clone_and_checkout_repo(repo_url, git_config.get("branch", "main"), str(target_path))
            if result.get("ok"):
                resolved = result.get("resolved_path", "")
                try:
                    rel = Path(resolved).relative_to(self.project_root)
                    resolved_str = str(rel)
                except Exception:
                    resolved_str = resolved
                current["runtime"]["working_dir"] = resolved_str
                current["git_config"]["target_dir"] = resolved_str
                # Keep env TARGET_REPO_DIR aligned
                if "env" in current["runtime"] and isinstance(current["runtime"]["env"], dict):
                    current["runtime"]["env"]["TARGET_REPO_DIR"] = resolved_str
                
                # Also register this in the general git_projects list
                try:
                    with self._conn() as conn:
                        row = conn.execute("SELECT value FROM settings WHERE key = 'git_projects'").fetchone()
                        projects = []
                        if row:
                            try:
                                projects = json.loads(row[0])
                            except Exception:
                                logging.warning("Failed to parse git_projects from DB")
                        
                        # Filter out any projects that have the same resolved path
                        projects = [p for p in projects if p.get("path") != resolved]
                        projects.append({
                            "name": Path(resolved).name,
                            "repo": repo_url,
                            "branch": git_config.get("branch", "main"),
                            "path": resolved
                        })
                        
                        val = json.dumps(projects, ensure_ascii=False)
                        conn.execute(
                            "INSERT OR REPLACE INTO settings(key, value, updated_at) VALUES('git_projects', ?, CURRENT_TIMESTAMP)",
                            (val,)
                        )
                except Exception as ex:
                    logging.error("[git] Failed to register auto-cloned project in settings: %s", ex)
            else:
                logging.error("[git] Auto-clone failed: %s", result.get("error"))

        self._apply_provider(current, payload)

        with self._conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO agents (id, config_json, prompt, updated_at) VALUES (?, ?, COALESCE((SELECT prompt FROM agents WHERE id=?), ''), CURRENT_TIMESTAMP)",
                (aid, json.dumps(current, ensure_ascii=False), aid),
            )
            conn.commit()
        self._sync_registry_from_db()

        prompt_value = payload.get("instruction")
        if prompt_value is None and "prompt" in payload:
            prompt_value = payload.get("prompt")
        if prompt_value is not None:
            self.set_prompt(aid, str(prompt_value or ""))
        return current

    def _docs_path(self, agent_id: str) -> Path:
        aid = self._slug(agent_id)
        agent = self._find(aid)
        if agent:
            rt = agent.get("runtime", {})
            working_dir = rt.get("working_dir")
            if working_dir:
                base = Path(working_dir)
                if not base.is_absolute():
                    base = self.project_root / base
                return base / "AGENTS.md"
        
        # Fallback to internal data dir
        return self.project_root / "data" / "agents" / aid / "AGENTS.md"

    def delete_agent(self, agent_id: str) -> dict[str, Any]:
        aid = self._slug(agent_id)
        
        # Determine paths before deletion
        docs_p = self._docs_path(aid)
        
        with self._conn() as conn:
            conn.execute("DELETE FROM agents WHERE id=?", (aid,))
            conn.commit()
        
        # Only delete docs if it's in the internal data/agents directory
        internal_data = self.project_root / "data" / "agents"
        if str(docs_p).startswith(str(internal_data)):
            if docs_p.exists():
                docs_p.unlink()
            if docs_p.parent.exists() and not any(docs_p.parent.iterdir()):
                docs_p.parent.rmdir()
        
        p = self._prompt_path(aid)
        if p.exists():
            p.unlink()

        self._sync_registry_from_db()
        return {"ok": True, "id": aid}

    def duplicate_agent(self, agent_id: str, new_id: str | None = None) -> dict[str, Any]:
        aid = self._slug(agent_id)
        current = self._find(aid)
        if not current:
            raise ValueError("Agent not found")
        
        if new_id:
            new_aid = self._slug(new_id)
            if self._find(new_aid):
                raise ValueError(f"Agent ID '{new_aid}' already exists")
        else:
            # Generate new ID
            new_aid = f"{aid}-copy"
            counter = 1
            while self._find(new_aid):
                new_aid = f"{aid}-copy-{counter}"
                counter += 1
        
        # Clone config
        new_config = json.loads(json.dumps(current))
        new_config["id"] = new_aid
        new_config["role"] = f"{new_config.get('role', aid)} (Copy)"
        
        # Update runtime paths if they follow the default pattern
        if "runtime" in new_config:
            rt = new_config["runtime"]
            for key in ("lock", "log", "db", "working_dir"):
                if key in rt and aid in str(rt[key]):
                    rt[key] = str(rt[key]).replace(aid, new_aid)
            if "plist" in rt and aid in str(rt["plist"]):
                rt["plist"] = str(rt["plist"]).replace(aid, new_aid)
            
            # Update env vars if they contain the old agent ID (e.g. TARGET_REPO_DIR)
            if "env" in rt and isinstance(rt["env"], dict):
                for k, v in rt["env"].items():
                    if isinstance(v, str) and aid in v:
                        rt["env"][k] = v.replace(aid, new_aid)

        # Get prompt
        prompt_data = self.get_prompt(aid)
        new_config["prompt"] = prompt_data.get("prompt", "")
        
        # Save new agent
        self.upsert_agent(new_config)
        
        # Copy data directory if exists
        old_data_dir = self.project_root / "data" / "agents" / aid
        new_data_dir = self.project_root / "data" / "agents" / new_aid
        if old_data_dir.exists() and old_data_dir.is_dir():
            new_data_dir.mkdir(parents=True, exist_ok=True)
            for item in old_data_dir.iterdir():
                if item.is_file():
                    # Skip lock file
                    if item.name == ".run.lock" or item.suffix == ".lock":
                        continue
                    shutil.copy2(item, new_data_dir / item.name.replace(aid, new_aid))
                elif item.is_dir():
                    shutil.copytree(item, new_data_dir / item.name, dirs_exist_ok=True)
                    
        return {"ok": True, "id": new_aid, "agent": self._find(new_aid)}

    def rename_agent(self, old_id: str, new_id: str) -> dict[str, Any]:
        old_aid = self._slug(old_id)
        new_aid = self._slug(new_id)
        if old_aid == new_aid:
            return {"ok": True, "id": old_aid}
        
        if self._find(new_aid):
            raise ValueError(f"Target Agent ID '{new_aid}' already exists")
            
        current = self._find(old_aid)
        if not current:
            raise ValueError("Agent not found")

        # 1. Duplicate to new ID (handles directory copy and config update)
        res = self.duplicate_agent(old_aid, new_id=new_aid)
        
        # 2. Delete old agent
        self.delete_agent(old_aid)
        
        return res

    def get_prompt(self, agent_id: str) -> dict[str, Any]:
        aid = self._slug(agent_id)
        with self._conn() as conn:
            row = conn.execute("SELECT prompt FROM agents WHERE id=?", (aid,)).fetchone()
        if not row:
            raise ValueError("Agent not found")
        p = self._prompt_path(aid)
        content = row["prompt"] or ""
        exists = p.exists()
        if not content and exists:
            content = p.read_text(encoding="utf-8")
        
        rel_path = str(p.relative_to(self.project_root)) if exists else ""
        return {"id": aid, "prompt": content, "path": rel_path}

    def set_prompt(self, agent_id: str, prompt: str) -> dict[str, Any]:
        aid = self._slug(agent_id)
        with self._conn() as conn:
            row = conn.execute("SELECT id FROM agents WHERE id=?", (aid,)).fetchone()
            if not row:
                raise ValueError("Agent not found")
            conn.execute(
                "UPDATE agents SET prompt=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                (prompt, aid),
            )
            conn.commit()
        p = self._prompt_path(aid)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(prompt, encoding="utf-8")
        return {"ok": True, "id": aid}

    def get_agent_docs(self, agent_id: str, working_dir: str | None = None) -> dict[str, Any]:
        aid = self._slug(agent_id)
        if working_dir:
            base = Path(working_dir)
            if not base.is_absolute():
                base = self.project_root / base
            p = base / "AGENTS.md"
        else:
            p = self._docs_path(aid)
        
        content = ""
        exists = p.exists()
        if exists:
            content = p.read_text(encoding="utf-8")
        return {"id": aid, "docs": content, "path": str(p), "exists": exists}

    def set_agent_docs(self, agent_id: str, docs: str) -> dict[str, Any]:
        aid = self._slug(agent_id)
        p = self._docs_path(aid)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(docs, encoding="utf-8")
        return {"ok": True, "id": aid, "path": str(p)}

    def list_tasks(self, agent_id: str, source: str | None = None) -> dict[str, Any]:
        aid = self._slug(agent_id)
        agent = self._find(aid)
        if not agent:
            raise ValueError("Agent not found")
        task_source = (source or (agent.get("task_source") or {}).get("type") or "local").lower()
        if task_source == "local":
            tasks_dir = ((agent.get("task_source") or {}).get("path") or f"data/agents/{aid}/tasks")
            base = self.project_root / tasks_dir
            base.mkdir(parents=True, exist_ok=True)
            items = []
            for p in sorted(base.glob("*.md")):
                items.append({"id": p.stem, "title": p.stem.replace("-", " "), "state": "local", "path": str(p)})
            return {"source": "local", "items": items}
        return {"source": task_source, "items": []}

    def list_directories(self, req_path: str | None) -> dict[str, Any]:
        if req_path:
            p = Path(req_path).expanduser()
            if not p.is_absolute():
                p = (self.project_root / p)
            p = p.resolve()
        else:
            p = self.project_root.resolve()
        if not p.exists() or not p.is_dir():
            raise ValueError("Directory not found")
        children = []
        try:
            for c in sorted(p.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                if c.name.startswith("."):
                    continue
                children.append({"name": c.name, "path": str(c), "is_dir": c.is_dir()})
        except Exception as e:
            raise ValueError(f"Cannot list directory: {e}")
        parent = p.parent if p != p.parent else p
        return {
            "path": str(p),
            "root": str(p),
            "parent": str(parent) if parent != p else None,
            "items": children,
        }

    def get_settings(self) -> dict[str, Any]:
        with self._conn() as conn:
            rows = conn.execute("SELECT key, value FROM settings ORDER BY key").fetchall()
        values = {r["key"]: r["value"] for r in rows}
        return {"items": values}

    def set_settings(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._conn() as conn:
            for k, v in payload.items():
                conn.execute(
                    "INSERT OR REPLACE INTO settings(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)",
                    (str(k), str(v)),
                )
            conn.commit()
        return self.get_settings()

    def get_secrets(self, reveal: bool = False) -> dict[str, Any]:
        with self._conn() as conn:
            rows = conn.execute("SELECT key, value FROM secrets ORDER BY key").fetchall()
        items = {}
        for r in rows:
            v = r["value"]
            if not reveal:
                v = "*" * min(max(len(v), 4), 12)
            items[r["key"]] = v
        return {"items": items}

    def set_secrets(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._conn() as conn:
            for k, v in payload.items():
                conn.execute(
                    "INSERT OR REPLACE INTO secrets(key, value, updated_at) VALUES(?, ?, CURRENT_TIMESTAMP)",
                    (str(k), str(v)),
                )
            conn.commit()
        return {"ok": True}

    def list_hooks(self, agent_id: str | None = None) -> list[dict[str, Any]]:
        with self._conn() as conn:
            if agent_id:
                rows = conn.execute(
                    "SELECT * FROM hooks WHERE agent_id=? ORDER BY id", (agent_id,)
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM hooks ORDER BY id").fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            out.append({
                "id": r["id"],
                "agent_id": r["agent_id"],
                "trigger": r["trigger"],
                "hook_type": r["hook_type"],
                "command": r["command"],
                "url": r["url"],
                "headers_json": r["headers_json"],
                "timeout": r["timeout"],
                "enabled": bool(r["enabled"]),
                "abort_on_fail": bool(r["abort_on_fail"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            })
        return out

    def get_hook(self, hook_id: str) -> dict[str, Any]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM hooks WHERE id=?", (hook_id,)).fetchone()
        if not row:
            raise ValueError(f"Hook '{hook_id}' not found")
        return {
            "id": row["id"],
            "agent_id": row["agent_id"],
            "trigger": row["trigger"],
            "hook_type": row["hook_type"],
            "command": row["command"],
            "url": row["url"],
            "headers_json": row["headers_json"],
            "timeout": row["timeout"],
            "enabled": bool(row["enabled"]),
            "abort_on_fail": bool(row["abort_on_fail"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def upsert_hook(self, payload: dict[str, Any]) -> dict[str, Any]:
        import uuid as _uuid
        raw_id = (payload.get("id") or "").strip()
        hook_id = self._slug(raw_id) if raw_id else ("hook-" + _uuid.uuid4().hex[:8])

        agent_id = str(payload.get("agent_id") or "").strip()
        if not agent_id:
            raise ValueError("agent_id is required")

        trigger = str(payload.get("trigger", "pre"))
        hook_type = str(payload.get("hook_type", "command"))

        with self._conn() as conn:
            existing = conn.execute(
                "SELECT id FROM hooks WHERE agent_id=? AND trigger=? AND id!=?",
                (agent_id, trigger, hook_id),
            ).fetchone()
            if existing:
                raise ValueError(
                    f"Agent '{agent_id}' already has a '{trigger}' hook (id={existing['id']}). "
                    f"Only one hook per trigger type is allowed."
                )

            conn.execute(
                """
                INSERT OR REPLACE INTO hooks
                    (id, agent_id, trigger, hook_type, command, url, headers_json,
                     timeout, enabled, abort_on_fail, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                """,
                (
                    hook_id,
                    agent_id,
                    trigger,
                    hook_type,
                    str(payload.get("command", "")),
                    str(payload.get("url", "")),
                    str(payload.get("headers_json", "{}")),
                    int(payload.get("timeout", 30)),
                    1 if bool(payload.get("enabled", True)) else 0,
                    1 if bool(payload.get("abort_on_fail", False)) else 0,
                ),
            )
            conn.commit()
        return self.get_hook(hook_id)

    def delete_hook(self, hook_id: str) -> dict[str, Any]:
        with self._conn() as conn:
            conn.execute("DELETE FROM hooks WHERE id=?", (hook_id,))
            conn.commit()
        return {"ok": True}


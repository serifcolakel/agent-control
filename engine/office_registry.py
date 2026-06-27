"""Map central registry.json into Office dashboard agent rows."""
from __future__ import annotations

from .config import load_registry


def dashboard_agents(registry_path: str | None = None) -> list[dict]:
    out: list[dict] = []
    for cfg in load_registry(registry_path):
        out.append({
            "id": cfg.id,
            "role": cfg.role,
            "emoji": cfg.emoji,
            "color": cfg.color,
            "log": cfg.log_path,
            "db": cfg.db_path,
            "lock": cfg.lock_path,
            "plist": cfg.plist_path,
            "label": cfg.launchd_label,
            "rooms": cfg.rooms or {},
            "command": [cfg.python_bin, cfg.runner_path, "--agent", cfg.id],
            "runtime": {"working_dir": cfg.working_dir},
        })
    return out

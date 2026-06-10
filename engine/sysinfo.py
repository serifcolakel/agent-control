from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any


def get_managed_services(service_filter: str = "agentctrl", project_root: Path | None = None) -> list[dict[str, Any]]:
    """Parse launchctl list to find matching managed services."""
    try:
        result = subprocess.run(["launchctl", "list"], capture_output=True, text=True, check=False)
        parsed: list[dict[str, Any]] = []
        for line in result.stdout.strip().split("\n"):
            if not line.strip():
                continue
            parts = line.split()
            if len(parts) >= 3:
                name = parts[2]
                if service_filter not in name:
                    continue
                parsed.append({
                    "pid": parts[0],
                    "status": parts[1],
                    "name": name,
                })
        return parsed
    except Exception:
        return []


def get_system_info(service_filter: str = "agentctrl", project_root: Path | None = None) -> dict[str, Any]:
    """Gather Agent Control related process info for the system monitor panel."""
    info = {"processes": [], "cli_active": False, "cpu_pct": 0, "ram_pct": 0, "native_services": []}
    try:
        info["native_services"] = get_managed_services(service_filter)
        active_labels = {s.get("name", "") for s in info["native_services"] if s.get("pid") != "-"}

        result = subprocess.run(
            ["ps", "aux"],
            capture_output=True, text=True, timeout=3
        )
        project_hint = str(project_root) if project_root else ""
        related_markers = ["agent-ctrl", "office.py", "runner.py", "com.agentctrl."]
        for line in result.stdout.splitlines():
            low = line.lower()
            parts = line.split()
            if len(parts) < 11:
                continue
            cmd_full = " ".join(parts[10:])
            cmd_low = cmd_full.lower()
            is_related = any(m in cmd_low for m in related_markers) or (project_hint.lower() in cmd_low)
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

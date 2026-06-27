from __future__ import annotations

import logging
import platform
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

# Cache config
_services_cache: list[dict[str, Any]] | None = None
_services_cache_time: float = 0.0
_services_cache_lock = threading.Lock()
SERVICES_CACHE_TTL: float = 6.0  # seconds

_sysinfo_cache: dict[str, Any] | None = None
_sysinfo_cache_time: float = 0.0
_sysinfo_cache_lock = threading.Lock()
SYSINFO_CACHE_TTL: float = 4.0  # seconds


def invalidate_services_cache() -> None:
    """Clear the cached service list and system stats to force a refresh on the next call."""
    global _services_cache, _sysinfo_cache
    with _services_cache_lock:
        _services_cache = None
        _services_cache_time = 0.0
    with _sysinfo_cache_lock:
        _sysinfo_cache = None
        _sysinfo_cache_time = 0.0


def get_managed_services(service_filter: str = "agentctrl") -> list[dict[str, Any]]:
    """Parse native service manager to find matching managed services."""
    global _services_cache, _services_cache_time
    now = time.time()
    with _services_cache_lock:
        if _services_cache is not None and (now - _services_cache_time) < SERVICES_CACHE_TTL:
            return _services_cache

    try:
        if platform.system() == "Darwin":
            result = subprocess.run(["launchctl", "list"], capture_output=True, text=True, check=False, timeout=10)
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
        elif platform.system() == "Linux":
            result = subprocess.run(
                ["systemctl", "--user", "list-units", f"{service_filter}*", "--all", "--no-legend"],
                capture_output=True, text=True, check=False, timeout=10
            )
            parsed: list[dict[str, Any]] = []
            for line in result.stdout.strip().split("\n"):
                if not line.strip():
                    continue
                parts = line.split()
                if len(parts) >= 4:
                    unit = parts[0]
                    name_raw = unit.replace(".service", "").replace(".timer", "")
                    name = name_raw.replace("agentctrl-", "com.agentctrl.")
                    
                    active = parts[2]
                    sub = parts[3]
                    pid = "-"
                    if active == "active" and sub == "running":
                        show_res = subprocess.run(
                            ["systemctl", "--user", "show", unit, "--property=MainPID"],
                            capture_output=True, text=True, check=False, timeout=2
                        )
                        for val in show_res.stdout.splitlines():
                            if val.startswith("MainPID="):
                                pid_val = val.split("=")[1].strip()
                                if pid_val and pid_val != "0":
                                    pid = pid_val
                    
                    existing = next((x for x in parsed if x["name"] == name), None)
                    if existing:
                        if existing["pid"] == "-" and pid != "-":
                            existing["pid"] = pid
                            existing["status"] = sub
                        continue
                        
                    parsed.append({
                        "pid": pid,
                        "status": sub,
                        "name": name,
                    })
        elif platform.system() == "Windows":
            result = subprocess.run(
                ["schtasks", "/query", "/fo", "csv", "/nh"],
                capture_output=True, text=True, check=False, timeout=10
            )
            parsed: list[dict[str, Any]] = []
            import csv
            import io
            reader = csv.reader(io.StringIO(result.stdout.strip()))
            for row in reader:
                if len(row) >= 3:
                    task_path = row[0]
                    task_name = task_path.lstrip("\\")
                    if "AgentCtrl_" in task_name or "com.agentctrl." in task_name:
                        agent_id = task_name.replace("AgentCtrl_", "").replace("com.agentctrl.", "")
                        name = f"com.agentctrl.{agent_id}"
                        status = row[2]
                        pid = "1" if status == "Running" else "-"
                        parsed.append({
                            "pid": pid,
                            "status": status,
                            "name": name,
                        })
        else:
            logging.info("sysinfo: skipping service manager on %s platform", platform.system())
            parsed = []
        with _services_cache_lock:
            _services_cache = parsed
            _services_cache_time = now
        return parsed
    except Exception as exc:
        logging.warning("sysinfo: managed services query failed: %s", exc)
        return []


def get_system_info(service_filter: str = "agentctrl", project_root: Path | None = None) -> dict[str, Any]:
    """Gather Agent Control related process info for the system monitor panel."""
    global _sysinfo_cache, _sysinfo_cache_time
    now = time.time()
    with _sysinfo_cache_lock:
        if _sysinfo_cache is not None and (now - _sysinfo_cache_time) < SYSINFO_CACHE_TTL:
            return _sysinfo_cache

    info: dict[str, Any] = {"processes": [], "opencode_active": False, "cpu_pct": 0, "ram_pct": 0, "native_services": []}
    try:
        info["native_services"] = get_managed_services(service_filter)
        system = platform.system()

        if system in ("Darwin", "Linux"):
            result = subprocess.run(
                ["ps", "aux"],
                capture_output=True, text=True, timeout=10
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
                if any(k in cmd_low for k in ["codex", "opencode", "claude", "gemini", "copilot"]) and not is_related:
                    continue
                if not is_related:
                    continue
                if "grep" in cmd_low or "ps aux" in cmd_low:
                    continue
                cpu = float(parts[2]) if parts[2].replace('.', '').isdigit() else 0
                mem = float(parts[3]) if parts[3].replace('.', '').isdigit() else 0
                info["processes"].append({"cmd": cmd_full[:90], "cpu": cpu, "mem": mem, "pid": parts[1]})
                if any(k in cmd_low for k in ["codex", "opencode", "claude", "gemini", "copilot"]):
                    info["opencode_active"] = True
            info["processes"] = sorted(info["processes"], key=lambda x: x["cpu"], reverse=True)[:10]
            info["cpu_pct"] = min(99, sum(p["cpu"] for p in info["processes"]))
            info["ram_pct"] = min(99, sum(p["mem"] for p in info["processes"]))
        elif system == "Windows":
            try:
                result = subprocess.run(
                    ["tasklist", "/FO", "CSV", "/NH"],
                    capture_output=True, text=True, timeout=10
                )
                project_hint = str(project_root) if project_root else ""
                related_markers = ["agent-ctrl", "office.py", "runner.py", "com.agentctrl."]
                cli_tools = ["codex", "opencode", "claude", "gemini", "copilot"]
                total_mem_mb = 0
                for line in result.stdout.splitlines():
                    parts = [p.strip('"') for p in line.split('","')]
                    if len(parts) < 5:
                        continue
                    name = parts[0].strip('"')
                    pid = parts[1]
                    mem_str = parts[4].strip('"').replace(",", "").replace(" K", "").strip()
                    try:
                        mem_kb = int(mem_str)
                    except ValueError:
                        mem_kb = 0
                    mem_mb = mem_kb / 1024
                    cmd_low = name.lower()
                    is_related = any(m in cmd_low for m in related_markers) or (project_hint.lower() in cmd_low)
                    is_cli = any(k in cmd_low for k in cli_tools)
                    if is_cli:
                        info["opencode_active"] = True
                    if not is_related:
                        continue
                    info["processes"].append({"cmd": name[:90], "cpu": 0, "mem": round(mem_mb, 1), "pid": pid})
                    total_mem_mb += mem_mb
                info["processes"] = sorted(info["processes"], key=lambda x: x["mem"], reverse=True)[:10]
                info["ram_pct"] = min(99, round(total_mem_mb / 1024, 1))
            except Exception as exc:
                logging.warning("sysinfo: Windows process query failed: %s", exc)
        else:
            logging.info("sysinfo: process info not available on %s", system)
    except Exception as e:
        info["error"] = str(e)

    with _sysinfo_cache_lock:
        _sysinfo_cache = info
        _sysinfo_cache_time = now
    return info

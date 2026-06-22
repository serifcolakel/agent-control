"""Plist generator for launchd agent services."""
from __future__ import annotations

from pathlib import Path

from .config import AgentConfig


def _render_env(cfg: AgentConfig) -> str:
    env = {"PYTHONUNBUFFERED": "1", "AGENT_ID": cfg.id}
    runtime_env = cfg.runtime.get("env", {})
    if isinstance(runtime_env, dict):
        for k, v in runtime_env.items():
            env[str(k)] = str(v)

    rows = []
    for k, v in env.items():
        rows.append(f"        <key>{k}</key>")
        rows.append(f"        <string>{v}</string>")
    return "\n".join(rows)


def _parse_cron(cron_expr: str) -> str:
    parts = cron_expr.strip().split()
    if len(parts) != 5:
        return ""
        
    def expand(val: str, max_val: int, offset: int = 0) -> list[int] | None:
        if val == "*":
            return None
        if val.startswith("*/"):
            step = int(val[2:])
            if step == 0:
                return None
            return list(range(offset, max_val, step))
        if "," in val:
            return [int(x) for x in val.split(",")]
        return [int(val)]

    try:
        mins = expand(parts[0], 60)
        hours = expand(parts[1], 24)
        days = expand(parts[2], 32, 1)
        months = expand(parts[3], 13, 1)
        weekdays = expand(parts[4], 8)
    except ValueError:
        return ""

    import itertools
    def mk_list(x): return x if x is not None else [None]
    
    dicts = []
    for m, h, d, mo, w in itertools.product(mk_list(mins), mk_list(hours), mk_list(days), mk_list(months), mk_list(weekdays)):
        rows = ["<dict>"]
        if m is not None: rows.append(f"<key>Minute</key><integer>{m}</integer>")
        if h is not None: rows.append(f"<key>Hour</key><integer>{h}</integer>")
        if d is not None: rows.append(f"<key>Day</key><integer>{d}</integer>")
        if mo is not None: rows.append(f"<key>Month</key><integer>{mo}</integer>")
        if w is not None: rows.append(f"<key>Weekday</key><integer>{w}</integer>")
        rows.append("</dict>")
        dicts.append("".join(rows))
    
    if not dicts:
        return ""
    if len(dicts) == 1:
        return f"<key>StartCalendarInterval</key>\n    {dicts[0]}"
    
    inner = "\n        ".join(dicts)
    return f"<key>StartCalendarInterval</key>\n    <array>\n        {inner}\n    </array>"


def render_plist(cfg: AgentConfig) -> str:
    project_root = str(Path(__file__).resolve().parent.parent)
    python_bin = cfg.python_bin
    runner_path = cfg.runner_path
    working_dir = Path(cfg.working_dir).expanduser()
    if not working_dir.is_absolute():
        working_dir = (Path(project_root) / working_dir).resolve()

    log_out = cfg.log_path.replace(".log", ".out.log")
    log_err = cfg.log_path.replace(".log", ".err.log")
    label = cfg.launchd_label
    keep_alive = cfg.launchd.get("keep_alive", True)
    if keep_alive is True:
        keep_alive_dict = """<true/>"""
    elif keep_alive is False:
        keep_alive_dict = """<false/>"""
    else:
        keep_alive_dict = """<dict>
        <key>SuccessfulExit</key>
        <false/>
    </dict>"""

    launchd_mode = cfg.launchd_mode
    schedule_block = ""
    if launchd_mode == "cron":
        cron_block = _parse_cron(cfg.cron_expression)
        if cron_block:
            schedule_block = f"\n    {cron_block}\n"
    elif launchd_mode == "job":
        interval = cfg.start_interval
        if interval > 0:
            schedule_block = f"""
    <key>StartInterval</key>
    <integer>{interval}</integer>
"""
    else:
        schedule_block = f"""
    <key>KeepAlive</key>
    {keep_alive_dict}

    <key>ThrottleInterval</key>
    <integer>{cfg.start_interval_seconds or 60}</integer>
"""

    Path(log_out).parent.mkdir(parents=True, exist_ok=True)
    Path(log_err).parent.mkdir(parents=True, exist_ok=True)

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{label}</string>

    <key>ProgramArguments</key>
    <array>
        <string>{python_bin}</string>
        <string>{runner_path}</string>
        <string>--agent</string>
        <string>{cfg.id}</string>
    </array>

    <key>WorkingDirectory</key>
    <string>{working_dir}</string>

    <key>RunAtLoad</key>
    <true/>
{schedule_block}

    <key>ProcessType</key>
    <string>Background</string>

    <key>EnvironmentVariables</key>
    <dict>
{_render_env(cfg)}
    </dict>

    <key>StandardOutPath</key>
    <string>{log_out}</string>

    <key>StandardErrorPath</key>
    <string>{log_err}</string>

    <key>ExitTimeOut</key>
    <integer>30</integer>
</dict>
</plist>
"""

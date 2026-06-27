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


def cron_to_systemd(cron_expr: str) -> str:
    parts = cron_expr.strip().split()
    if len(parts) != 5:
        return "*-*-* *:00/5:00"  # fallback
    m, h, dom, mon, dow = parts
    def parse_field(f, default="*"):
        if f == "*":
            return default
        if f.startswith("*/"):
            return f"0/{f[2:]}"
        return f
    min_val = parse_field(m, "00")
    hour_val = parse_field(h, "*")
    dom_val = parse_field(dom, "*")
    mon_val = parse_field(mon, "*")
    dow_map = {
        "0": "Sun", "1": "Mon", "2": "Tue", "3": "Wed", "4": "Thu", "5": "Fri", "6": "Sat", "7": "Sun",
        "*": ""
    }
    dow_val = dow_map.get(dow, "")
    if dow_val:
        return f"{dow_val} *-{mon_val}-{dom_val} {hour_val}:{min_val}:00"
    return f"*-{mon_val}-{dom_val} {hour_val}:{min_val}:00"


def _render_systemd_env(cfg: AgentConfig) -> str:
    env = {"PYTHONUNBUFFERED": "1", "AGENT_ID": cfg.id}
    runtime_env = cfg.runtime.get("env", {})
    if isinstance(runtime_env, dict):
        for k, v in runtime_env.items():
            env[str(k)] = str(v)
    return "\n".join(f'Environment="{k}={v}"' for k, v in env.items())


def render_systemd_service(cfg: AgentConfig) -> str:
    project_root = str(Path(__file__).resolve().parent.parent)
    python_bin = cfg.python_bin
    runner_path = cfg.runner_path
    working_dir = Path(cfg.working_dir).expanduser()
    if not working_dir.is_absolute():
        working_dir = (Path(project_root) / working_dir).resolve()

    log_out = cfg.log_path.replace(".log", ".out.log")
    log_err = cfg.log_path.replace(".log", ".err.log")
    Path(log_out).parent.mkdir(parents=True, exist_ok=True)
    Path(log_err).parent.mkdir(parents=True, exist_ok=True)

    launchd_mode = cfg.launchd_mode
    is_oneshot = launchd_mode in ("cron", "job")
    service_type = "oneshot" if is_oneshot else "simple"
    once_arg = " --once" if is_oneshot else ""

    exec_start = f"/bin/sh -c 'exec {python_bin} {runner_path} --agent {cfg.id}{once_arg} >> {log_out} 2>> {log_err}'"
    restart_block = "" if is_oneshot else "Restart=always\nRestartSec=10"
    env_lines = _render_systemd_env(cfg)

    return f"""[Unit]
Description=Agent Control Service - {cfg.role or cfg.id}
After=network.target

[Service]
Type={service_type}
WorkingDirectory={working_dir}
ExecStart={exec_start}
{restart_block}
{env_lines}

[Install]
WantedBy=default.target
"""


def render_systemd_timer(cfg: AgentConfig) -> str:
    launchd_mode = cfg.launchd_mode
    if launchd_mode == "cron":
        calendar_spec = cron_to_systemd(cfg.cron_expression)
        trigger_block = f"OnCalendar={calendar_spec}"
    elif launchd_mode == "job":
        interval = cfg.start_interval
        trigger_block = f"OnUnitActiveSec={interval}\nOnBootSec=10"
    else:
        trigger_block = "OnUnitActiveSec=60\nOnBootSec=10"

    return f"""[Unit]
Description=Agent Control Timer - {cfg.role or cfg.id}

[Timer]
{trigger_block}
Unit=agentctrl-{cfg.id}.service

[Install]
WantedBy=timers.target
"""


def render_windows_task_xml(cfg: AgentConfig) -> str:
    project_root = str(Path(__file__).resolve().parent.parent)
    python_bin = cfg.python_bin
    runner_path = cfg.runner_path
    working_dir = Path(cfg.working_dir).expanduser()
    if not working_dir.is_absolute():
        working_dir = (Path(project_root) / working_dir).resolve()

    log_out = cfg.log_path.replace(".log", ".out.log")
    log_err = cfg.log_path.replace(".log", ".err.log")
    Path(log_out).parent.mkdir(parents=True, exist_ok=True)
    Path(log_err).parent.mkdir(parents=True, exist_ok=True)

    launchd_mode = cfg.launchd_mode
    is_oneshot = launchd_mode in ("cron", "job")
    once_arg = " --once" if is_oneshot else ""

    if launchd_mode == "job":
        interval_seconds = cfg.start_interval
        triggers_block = f"""    <LogonTrigger>
      <Enabled>true</Enabled>
      <Repetition>
        <Interval>PT{interval_seconds}S</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
    </LogonTrigger>"""
    elif launchd_mode == "cron":
        parts = cfg.cron_expression.strip().split()
        interval_mins = 5
        if len(parts) == 5 and parts[0].startswith("*/"):
            try:
                interval_mins = int(parts[0][2:])
            except ValueError:
                pass
        triggers_block = f"""    <LogonTrigger>
      <Enabled>true</Enabled>
      <Repetition>
        <Interval>PT{interval_mins}M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
    </LogonTrigger>"""
    else:
        triggers_block = """    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>"""

    exec_args = f'/c "{python_bin} {runner_path} --agent {cfg.id}{once_arg} >> {log_out} 2>> {log_err}"'

    return f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Agent Control - {cfg.role or cfg.id}</Description>
  </RegistrationInfo>
  <Triggers>
{triggers_block}
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>cmd.exe</Command>
      <Arguments>{exec_args}</Arguments>
      <WorkingDirectory>{working_dir}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"""


def render_plist(cfg: AgentConfig) -> str:
    import platform
    system = platform.system()
    if system == "Linux":
        return render_systemd_service(cfg)
    elif system == "Windows":
        return render_windows_task_xml(cfg)

    # macOS (Darwin) fallback:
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

"""launchd, systemd, and schtasks lifecycle helpers for Agent Control agents.
   Falls back gracefully on non-macOS platforms."""
from __future__ import annotations

import logging
import platform
import subprocess
from pathlib import Path


def _domain_target(label: str) -> str:
    uid = subprocess.check_output(["id", "-u"], text=True, timeout=10).strip()
    return f"gui/{uid}/{label}"


def _run_launchctl(args: list[str]) -> None:
    subprocess.run(
        ["launchctl", *args],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=5,
    )


def write_plist(plist_path: str, content: str) -> Path:
    p = Path(plist_path).expanduser()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding="utf-8")
    return p


def bootstrap(plist_path: str, label: str) -> None:
    system = platform.system()
    agent_id = label.replace("com.agentctrl.", "")
    p = str(Path(plist_path).expanduser())

    if system == "Darwin":
        uid = subprocess.check_output(["id", "-u"], text=True, timeout=10).strip()
        target = _domain_target(label)
        _run_launchctl(["bootout", target])
        _run_launchctl(["bootstrap", f"gui/{uid}", p])
        _run_launchctl(["enable", target])

    elif system == "Linux":
        from engine.config import load_agent_config
        from engine.plist import render_systemd_timer
        
        try:
            cfg = load_agent_config(agent_id)
        except Exception as exc:
            logging.warning("launchd.bootstrap: failed to load agent config for %s: %s", agent_id, exc)
            return

        if cfg.launchd_mode in ("cron", "job"):
            timer_content = render_systemd_timer(cfg)
            timer_path = plist_path.replace(".service", ".timer")
            write_plist(timer_path, timer_content)

            subprocess.run(["systemctl", "--user", "daemon-reload"], check=False, timeout=10)
            subprocess.run(["systemctl", "--user", "enable", f"agentctrl-{agent_id}.timer"], check=False, timeout=10)
            subprocess.run(["systemctl", "--user", "start", f"agentctrl-{agent_id}.timer"], check=False, timeout=10)
        else:
            subprocess.run(["systemctl", "--user", "daemon-reload"], check=False, timeout=10)
            subprocess.run(["systemctl", "--user", "enable", f"agentctrl-{agent_id}.service"], check=False, timeout=10)
            subprocess.run(["systemctl", "--user", "start", f"agentctrl-{agent_id}.service"], check=False, timeout=10)

    elif system == "Windows":
        task_name = f"AgentCtrl_{agent_id}"
        subprocess.run(["schtasks", "/create", "/xml", p, "/tn", task_name, "/f"], check=False, timeout=10)
        subprocess.run(["schtasks", "/run", "/tn", task_name], check=False, timeout=10)

    else:
        logging.warning("bootstrap: unsupported system %s", system)


def bootout(label: str) -> None:
    system = platform.system()
    agent_id = label.replace("com.agentctrl.", "")

    if system == "Darwin":
        _run_launchctl(["bootout", _domain_target(label)])

    elif system == "Linux":
        subprocess.run(["systemctl", "--user", "stop", f"agentctrl-{agent_id}.timer"], check=False, timeout=10)
        subprocess.run(["systemctl", "--user", "disable", f"agentctrl-{agent_id}.timer"], check=False, timeout=10)
        subprocess.run(["systemctl", "--user", "stop", f"agentctrl-{agent_id}.service"], check=False, timeout=10)
        subprocess.run(["systemctl", "--user", "disable", f"agentctrl-{agent_id}.service"], check=False, timeout=10)

    elif system == "Windows":
        task_name = f"AgentCtrl_{agent_id}"
        subprocess.run(["schtasks", "/end", "/tn", task_name], check=False, timeout=10)
        subprocess.run(["schtasks", "/delete", "/tn", task_name, "/f"], check=False, timeout=10)

    else:
        logging.warning("bootout: unsupported system %s", system)

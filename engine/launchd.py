"""launchd lifecycle helpers for Agent Control agents.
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
    if platform.system() != "Darwin":
        logging.warning("launchd.bootstrap skipped on %s", platform.system())
        return
    p = str(Path(plist_path).expanduser())
    uid = subprocess.check_output(["id", "-u"], text=True, timeout=10).strip()
    target = _domain_target(label)
    _run_launchctl(["bootout", target])
    _run_launchctl(["bootstrap", f"gui/{uid}", p])
    _run_launchctl(["enable", target])


def bootout(label: str) -> None:
    if platform.system() != "Darwin":
        logging.warning("launchd.bootout skipped on %s", platform.system())
        return
    _run_launchctl(["bootout", _domain_target(label)])

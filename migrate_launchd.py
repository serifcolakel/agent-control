#!/usr/bin/env python3
from __future__ import annotations

import argparse
import logging
import os
import platform
import subprocess
from pathlib import Path

from engine.config import load_registry
from engine.launchd import bootstrap, bootout, write_plist
from engine.plist import render_plist


LEGACY_LABELS = [
    "com.agentctrl.agent-office-python",
    "com.agentctrl.analyst",
    "com.agentctrl.dev",
]


def _run(cmd: list[str]) -> tuple[int, str, str]:
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate legacy com.agentctrl launchd services to com.agentctrl")
    parser.add_argument("--apply", action="store_true", help="Apply changes (default is dry-run)")
    parser.add_argument("--registry", default=None, help="Optional registry.json path")
    args = parser.parse_args()

    cfgs = load_registry(args.registry)

    if platform.system() != "Darwin":
        logging.warning("launchd migration is only supported on macOS (Darwin), skipping")
        return

    logging.info("Legacy labels status:")
    for label in LEGACY_LABELS:
        uid = subprocess.check_output(["id", "-u"], text=True, timeout=10).strip()
        rc, out, err = _run(["launchctl", "print", f"gui/{uid}/{label}"])
        state = "loaded" if rc == 0 else "not-loaded"
        logging.info("- %s: %s", label, state)
        if err and rc != 0:
            logging.debug("launchctl print stderr for %s: %s", label, err)

    logging.info("Target labels:")
    for cfg in cfgs:
        logging.info("- %s (%s)", cfg.launchd_label, cfg.id)

    if not args.apply:
        logging.info("Dry-run only. Use --apply to execute bootout/bootstrap.")
        return

    for label in LEGACY_LABELS:
        try:
            bootout(label)
            logging.info("bootout legacy: %s", label)
        except Exception as exc:
            logging.warning("bootout failed (%s): %s", label, exc)

    for cfg in cfgs:
        plist_content = render_plist(cfg)
        plist_path = write_plist(cfg.plist_path, plist_content)
        bootstrap(str(plist_path), cfg.launchd_label)
        logging.info("bootstrapped: %s -> %s", cfg.launchd_label, plist_path)


if __name__ == "__main__":
    main()

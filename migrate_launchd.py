#!/usr/bin/env python3
from __future__ import annotations

import argparse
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

    print("Legacy labels status:")
    for label in LEGACY_LABELS:
        rc, out, err = _run(["launchctl", "print", f"gui/{subprocess.check_output(['id','-u'], text=True).strip()}/{label}"])
        state = "loaded" if rc == 0 else "not-loaded"
        print(f"- {label}: {state}")
        if err and rc != 0:
            pass

    print("\nTarget labels:")
    for cfg in cfgs:
        print(f"- {cfg.launchd_label} ({cfg.id})")

    if not args.apply:
        print("\nDry-run only. Use --apply to execute bootout/bootstrap.")
        return

    for label in LEGACY_LABELS:
        try:
            bootout(label)
            print(f"bootout legacy: {label}")
        except Exception as exc:
            print(f"bootout failed ({label}): {exc}")

    for cfg in cfgs:
        plist_content = render_plist(cfg)
        plist_path = write_plist(cfg.plist_path, plist_content)
        bootstrap(str(plist_path), cfg.launchd_label)
        print(f"bootstrapped: {cfg.launchd_label} -> {plist_path}")


if __name__ == "__main__":
    main()

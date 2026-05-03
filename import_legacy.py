#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from engine.control_plane import ControlPlane
from engine.legacy_import import import_legacy_folders


def main() -> None:
    parser = argparse.ArgumentParser(description="Import legacy agent folders into agent-ctrl")
    parser.add_argument("--include", nargs="*", default=None, help="Folder names to include (default: known legacy folders)")
    parser.add_argument("--registry", default=None, help="Override registry path")
    args = parser.parse_args()

    project_root = Path(__file__).resolve().parent.parent
    registry_path = Path(
        args.registry
        or os.getenv("AGENT_CTRL_REGISTRY_PATH")
        or str(project_root / "registry.json")
    )

    cp = ControlPlane(registry_path, project_root)
    result = import_legacy_folders(cp, project_root, include=args.include)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

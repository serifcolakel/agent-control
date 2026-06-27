"""Automatic CLI provider detection, installation, and status reporting.

Cross-platform installer for all 5 supported CLI tools:
opencode, codex, claude, gemini, copilot.
"""

from __future__ import annotations

import logging
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

# ── Cross-platform install commands ──────────────────────────────────────
# Each entry: {platform: (shell, install_command)}
# Platform keys: "darwin", "linux", "windows"
_INSTALL_COMMANDS: dict[str, dict[str, tuple[str, str]]] = {
    "opencode": {
        "darwin": ("bash", 'curl -fsSL https://opencode.ai/install | bash'),
        "linux":  ("bash", 'curl -fsSL https://opencode.ai/install | bash'),
        "windows": ("powershell", "scoop install opencode"),
    },
    "codex": {
        "darwin":  ("bash", 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'),
        "linux":   ("bash", 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'),
        "windows": ("powershell", 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"'),
    },
    "claude": {
        "darwin":  ("bash", 'curl -fsSL https://claude.ai/install.sh | bash'),
        "linux":   ("bash", 'curl -fsSL https://claude.ai/install.sh | bash'),
        "windows": ("powershell", 'irm https://claude.ai/install.ps1 | iex'),
    },
    "gemini": {
        "darwin":  ("bash", "npm install -g @google/gemini-cli"),
        "linux":   ("bash", "npm install -g @google/gemini-cli"),
        "windows": ("powershell", "npm install -g @google/gemini-cli"),
    },
    "copilot": {
        "darwin":  ("bash", "npm install -g @github/cli-copilot"),
        "linux":   ("bash", "npm install -g @github/cli-copilot"),
        "windows": ("powershell", "npm install -g @github/cli-copilot"),
    },
}

_FALLBACK_INSTALL: dict[str, list[tuple[str, str]]] = {
    "opencode": [
        ("bash", "npm install -g opencode-ai"),
    ],
    "codex": [
        ("bash", "npm install -g @openai/codex"),
    ],
    "claude": [
        ("bash", "npm install -g @anthropic-ai/claude-code"),
        ("powershell", "winget install Anthropic.ClaudeCode"),
    ],
    "gemini": [
        ("bash", "brew install gemini-cli"),
    ],
    "copilot": [],
}

# ── Help text per tool ───────────────────────────────────────────────────
_TOOL_HELP: dict[str, str] = {
    "opencode": "Open-source AI coding agent for the terminal.",
    "codex": "OpenAI's coding agent — runs locally from your terminal.",
    "claude": "Anthropic's official command-line agent for software engineering.",
    "gemini": "Google's Gemini AI CLI with 1M token context window.",
    "copilot": "GitHub Copilot CLI — AI pair programmer in your terminal.",
}


def _current_platform() -> str:
    """Return normalized platform key: darwin, linux, or windows."""
    sys_platform = platform.system().lower()
    if sys_platform in ("darwin", "linux", "windows"):
        return sys_platform
    # Treat anything else as linux-like
    return "linux"


def get_known_tools() -> list[str]:
    """Return the list of all known CLI tool IDs."""
    return list(_INSTALL_COMMANDS.keys())


def get_tool_info(tool_id: str) -> dict[str, Any]:
    """Return metadata about a tool: id, name, installed, help, install_command."""
    system = _current_platform()
    binary_path = shutil.which(tool_id)
    return {
        "id": tool_id,
        "name": tool_id.capitalize(),
        "installed": binary_path is not None,
        "binary_path": binary_path or "",
        "help": _TOOL_HELP.get(tool_id, ""),
        "install_command": get_install_command(tool_id),
        "platform": system,
    }


def get_install_command(tool_id: str) -> str:
    """Return the recommended install command for the current platform."""
    system = _current_platform()
    tool_commands = _INSTALL_COMMANDS.get(tool_id, {})
    entry = tool_commands.get(system)
    if entry:
        return entry[1]
    # Fallback: try any platform
    for plat, (shell, cmd) in tool_commands.items():
        return cmd
    return ""


def get_all_tools_status() -> dict[str, Any]:
    """Return install status for all known CLI tools."""
    items: list[dict[str, Any]] = []
    for tool_id in get_known_tools():
        items.append(get_tool_info(tool_id))
    return {"items": items, "platform": _current_platform()}


def detect_tool(tool_id: str) -> bool:
    """Check if a CLI tool is installed and on PATH."""
    if not tool_id:
        return False
    # Direct which
    if shutil.which(tool_id):
        return True
    # Check common paths
    for base in _common_bin_dirs():
        if (base / tool_id).exists():
            return True
    return False


def _common_bin_dirs() -> list[Path]:
    """List platform-specific binary directories."""
    dirs: list[Path] = []
    home = Path.home()
    for p in sorted(home.glob(".nvm/versions/node/*/bin")):
        if p.exists() and p.is_dir():
            dirs.append(p)
    for p in (
        home / ".local" / "bin",
        home / "bin",
        Path("/opt/homebrew/bin"),
        Path("/usr/local/bin"),
        Path("/usr/bin"),
        Path("/bin"),
    ):
        if p.exists() and p.is_dir():
            dirs.append(p)
    # Windows-specific
    if _current_platform() == "windows":
        appdata = Path(os.environ.get("APPDATA", ""))
        if appdata.exists():
            dirs.append(appdata / "npm")
        local = Path(os.environ.get("LOCALAPPDATA", ""))
        if local.exists():
            dirs.append(local / "npm-cache")
    return list(dict.fromkeys(dirs))


def install_tool(tool_id: str, timeout: int = 120) -> dict[str, Any]:
    """Install a CLI tool for the current platform.

    Returns dict with: success, command, stdout, stderr, exit_code.
    """
    system = _current_platform()
    tool_commands = _INSTALL_COMMANDS.get(tool_id)

    if not tool_commands:
        return {
            "success": False,
            "error": f"Unknown tool: {tool_id}",
            "command": "",
        }

    entry = tool_commands.get(system)
    fallbacks = _FALLBACK_INSTALL.get(tool_id, [])

    if not entry and not fallbacks:
        return {
            "success": False,
            "error": f"No install method known for {tool_id} on {system}",
            "command": "",
        }

    # Try primary command
    commands_to_try: list[tuple[str, str]] = []
    if entry:
        commands_to_try.append(entry)
    commands_to_try.extend(fallbacks)

    last_error = ""
    for shell, cmd in commands_to_try:
        logger.info("Installing %s via: %s", tool_id, cmd)
        try:
            if shell == "powershell":
                result = subprocess.run(
                    ["powershell", "-Command", cmd],
                    capture_output=True, text=True, timeout=timeout,
                    env={**os.environ, "CI": "true", "GIT_TERMINAL_PROMPT": "0"},
                )
            else:
                result = subprocess.run(
                    cmd,
                    shell=True, capture_output=True, text=True, timeout=timeout,
                    env={**os.environ, "CI": "true", "GIT_TERMINAL_PROMPT": "0"},
                )

            if result.returncode == 0:
                # Verify install succeeded
                if detect_tool(tool_id):
                    return {
                        "success": True,
                        "command": cmd,
                        "stdout": result.stdout.strip(),
                        "stderr": result.stderr.strip(),
                        "exit_code": 0,
                    }
                else:
                    last_error = f"Command succeeded but {tool_id} not found on PATH after install"
                    logger.warning(last_error)
            else:
                last_error = result.stderr.strip() or f"exit code {result.returncode}"
                logger.warning("Install attempt for %s failed: %s", tool_id, last_error)
        except subprocess.TimeoutExpired:
            last_error = f"Install command timed out after {timeout}s"
            logger.warning("Install timeout for %s", tool_id)
        except FileNotFoundError:
            last_error = f"Shell not found: {shell}"
            logger.warning(last_error)
        except Exception as exc:
            last_error = str(exc)
            logger.warning("Install exception for %s: %s", tool_id, exc)

    return {
        "success": False,
        "error": last_error,
        "command": commands_to_try[0][1] if commands_to_try else "",
    }


def ensure_tool(tool_id: str, auto_install: bool = True) -> bool:
    """Ensure a CLI tool is available. Optionally auto-install if missing."""
    if detect_tool(tool_id):
        return True
    if not auto_install:
        return False
    result = install_tool(tool_id)
    return result.get("success", False)

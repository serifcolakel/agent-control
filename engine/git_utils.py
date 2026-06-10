"""Git helpers for agent branch management."""
from __future__ import annotations

import logging
import subprocess
from pathlib import Path


def _run(args: list[str], cwd: str | None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, capture_output=True, text=True, check=False, cwd=cwd)


def current_branch(repo_dir: str = ".") -> str:
    r = _run(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=repo_dir)
    return r.stdout.strip() or "HEAD"


def create_branch(agent_id: str, task_id: str, repo_dir: str = ".") -> str:
    """Checkout or create branch '{agent_id}/{task_id}'. Returns branch name."""
    branch = f"{agent_id}/{task_id.lower().replace(' ', '-')}"
    existing = _run(["git", "branch", "--list", branch], cwd=repo_dir)

    if existing.stdout.strip():
        _run(["git", "checkout", branch], cwd=repo_dir)
        logging.info("[git] Checked out existing branch: %s", branch)
    else:
        r = _run(["git", "checkout", "-b", branch], cwd=repo_dir)
        if r.returncode != 0:
            logging.error("[git] Failed to create branch %s: %s", branch, r.stderr)
            return current_branch(repo_dir)
        logging.info("[git] Created and checked out: %s", branch)

    return branch


def commit_all(message: str, repo_dir: str = ".") -> bool:
    """Stage all changes and commit. Returns True if commit was made."""
    _run(["git", "add", "--update"], cwd=repo_dir)
    status = _run(["git", "status", "--porcelain"], cwd=repo_dir)
    if not status.stdout.strip():
        return False
    r = _run(["git", "commit", "-m", message], cwd=repo_dir)
    if r.returncode != 0:
        logging.error("[git] Commit failed: %s", r.stderr)
        return False
    return True


def push_branch(branch: str, repo_dir: str = ".") -> bool:
    r = _run(["git", "push", "--set-upstream", "origin", branch], cwd=repo_dir)
    if r.returncode != 0:
        logging.error("[git] Push failed: %s", r.stderr)
        return False
    return True

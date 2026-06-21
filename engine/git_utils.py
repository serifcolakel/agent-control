"""Git helpers for agent branch management."""
from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from typing import Any


_GIT_TIMEOUT = 60


def _run(args: list[str], cwd: str | None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, capture_output=True, text=True, check=False, cwd=cwd, timeout=_GIT_TIMEOUT)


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


def clone_and_checkout_repo(repo_url: str, branch: str, target_dir: str) -> dict[str, Any]:
    """Clones the repository to target_dir and checks out the specified branch.

    If the repository is already cloned, fetches updates and checkouts the branch.
    """
    path = Path(target_dir)
    # Ensure parent directory exists
    path.parent.mkdir(parents=True, exist_ok=True)

    git_dir = path / ".git"
    if git_dir.exists() and git_dir.is_dir():
        # Already cloned, update and switch branch
        logging.info("[git] Target directory %s is already a git repo. Fetching...", target_dir)
        r = _run(["git", "fetch", "origin"], cwd=str(path))
        if r.returncode != 0:
            return {"ok": False, "error": f"Failed to fetch updates: {r.stderr.strip()}"}
    else:
        # Clone fresh
        logging.info("[git] Cloning %s into %s...", repo_url, target_dir)
        r = _run(["git", "clone", "--recursive", repo_url, str(path)], cwd=None)
        if r.returncode != 0:
            return {"ok": False, "error": f"Failed to clone repository: {r.stderr.strip()}"}

    # Checkout target branch
    logging.info("[git] Checking out branch %s...", branch)
    r = _run(["git", "checkout", branch], cwd=str(path))
    if r.returncode != 0:
        # Try to checkout and track remote branch if it doesn't exist locally
        r = _run(["git", "checkout", "-b", branch, f"origin/{branch}"], cwd=str(path))
        if r.returncode != 0:
            return {"ok": False, "error": f"Failed to checkout branch '{branch}': {r.stderr.strip()}"}

    # Try to pull latest changes to keep it in sync (soft-fail)
    _run(["git", "pull", "origin", branch], cwd=str(path))

    return {"ok": True, "resolved_path": str(path.resolve())}


def get_remote_url(repo_dir: str = ".") -> str:
    """Retrieve the remote origin URL of a cloned git repository."""
    r = _run(["git", "config", "--get", "remote.origin.url"], cwd=repo_dir)
    return r.stdout.strip()



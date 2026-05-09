from __future__ import annotations

import json
import os
import shutil
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter


def _resolve_gh_bin() -> str | None:
    override = os.getenv("GH_BIN", "").strip()
    if override:
        return override
    found = shutil.which("gh")
    if found:
        return found
    for candidate in (
        "/opt/homebrew/bin/gh",
        "/usr/local/bin/gh",
        "/usr/bin/gh",
    ):
        if Path(candidate).exists():
            return candidate
    return None


class GitHubTrackerAdapter(TrackerAdapter):
    def __init__(
        self,
        repo: str,
        token: str,
        states: dict[str, Any] | None = None,
        timeout_seconds: int = 30,
    ) -> None:
        if not repo:
            raise ValueError("GitHub repo is required (owner/repo)")
        self.repo = repo
        self.token = token
        self.timeout_seconds = timeout_seconds
        self.states = states or {}
        self._gh_bin = _resolve_gh_bin()

        self.trigger_states = [str(x).strip() for x in (self.states.get("trigger") or []) if str(x).strip()]
        self.in_progress_state = str(self.states.get("in_progress") or "in-progress").strip()
        self.next_state = str(self.states.get("next_state") or "done").strip()
        self.done_label = str(self.states.get("done_label") or "done").strip()
        self.requeue_state = str(self.states.get("requeue_state") or "todo").strip()

    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        qs = urllib.parse.urlencode({"state": "open", "per_page": str(limit), "sort": "updated", "direction": "desc"})
        url = f"https://api.github.com/repos/{self.repo}/issues?{qs}"
        nodes = self._request("GET", url)

        tasks: list[Task] = []
        for node in nodes:
            if "pull_request" in node:
                continue
            labels = [x.get("name", "") for x in node.get("labels", []) if x.get("name")]
            state_name = self._pick_state(labels)
            if state_name is None:
                continue

            tasks.append(
                Task(
                    id=str(node.get("number")),
                    identifier=node.get("title", f"#{node.get('number')}")[:72],
                    title=node.get("title", "Untitled issue"),
                    description=node.get("body") or "",
                    priority=3,
                    state_name=state_name,
                    url=node.get("html_url", ""),
                    labels=labels,
                    metadata={"number": node.get("number")},
                )
            )
        return tasks

    def move_to_in_progress(self, task: Task) -> None:
        labels = [l for l in task.labels if l and l not in self.trigger_states and l != self.next_state]
        if self.in_progress_state and self.in_progress_state not in labels:
            labels.append(self.in_progress_state)
        self._update_issue_labels(int(task.id), labels)
        task.state_name = self.in_progress_state
        task.labels = labels

    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        body = (result.raw_output or result.summary or "").strip()
        if not body:
            return
        url = f"https://api.github.com/repos/{self.repo}/issues/{int(task.id)}/comments"
        try:
            self._request("POST", url, {"body": body})
        except Exception:
            self._comment_via_gh_issue(int(task.id), body)

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        labels = [l for l in task.labels if l and l != self.in_progress_state]
        for label in (self.next_state, self.done_label):
            if label and label not in labels:
                labels.append(label)

        issue_number = int(task.id)
        previous_labels = list(task.labels)
        try:
            self._update_issue_labels(issue_number, labels)
        except Exception:
            self._edit_labels_via_gh_issue(issue_number, labels, previous_labels)
        task.labels = labels

    def _pick_state(self, labels: list[str]) -> str | None:
        if not self.trigger_states:
            if self.in_progress_state and self.in_progress_state in labels:
                return self.in_progress_state
            return labels[0] if labels else "open"
        for state in self.trigger_states:
            if state in labels:
                return state
        if self.in_progress_state in labels:
            return self.in_progress_state
        return None

    def _update_issue_labels(self, issue_number: int, labels: list[str]) -> None:
        url = f"https://api.github.com/repos/{self.repo}/issues/{issue_number}"
        self._request("PATCH", url, {"labels": labels})

    def _request(self, method: str, url: str, body: dict[str, Any] | None = None) -> Any:
        if not self.token:
            if self._gh_bin:
                return self._request_via_gh(method, url, body)
            raise ValueError("GITHUB_TOKEN is required or GitHub CLI (gh) must be installed/authenticated")

        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")

        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {self.token}",
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
                "User-Agent": "agent-control-engine",
            },
        )

        try:
            with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                raw = resp.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            if exc.code in {401, 403} and self._gh_bin:
                # Token missing/expired/insufficient; fallback to gh auth session if available.
                return self._request_via_gh(method, url, body)
            raise RuntimeError(f"GitHub API HTTP {exc.code}: {detail}") from exc

        if not raw.strip():
            return {}
        return json.loads(raw)

    def _request_via_gh(self, method: str, url: str, body: dict[str, Any] | None = None) -> Any:
        if not self._gh_bin:
            raise RuntimeError("GitHub CLI (gh) is not installed")
        endpoint = url.replace("https://api.github.com", "", 1)
        cmd = [self._gh_bin, "api", "-X", method.upper(), endpoint]
        if body is not None:
            cmd += ["--input", "-"]
        env = os.environ.copy()
        env.setdefault("CI", "1")
        env.setdefault("GH_PROMPT_DISABLED", "1")
        # Force gh to use its own authenticated account instead of inherited PAT env vars.
        for key in (
            "GITHUB_TOKEN",
            "GH_TOKEN",
            "GH_ENTERPRISE_TOKEN",
            "GITHUB_ENTERPRISE_TOKEN",
        ):
            env.pop(key, None)
        payload = json.dumps(body).encode("utf-8") if body is not None else None
        try:
            cp = subprocess.run(
                cmd,
                input=payload,
                capture_output=True,
                timeout=self.timeout_seconds,
                check=False,
                env=env,
            )
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(f"gh api timeout after {self.timeout_seconds}s: {endpoint}") from exc
        if cp.returncode != 0:
            err = (cp.stderr or cp.stdout or b"").decode("utf-8", errors="replace")
            raise RuntimeError(f"gh api failed ({cp.returncode}): {err}")
        raw = (cp.stdout or b"").decode("utf-8", errors="replace").strip()
        if not raw:
            return {}
        return json.loads(raw)

    def _comment_via_gh_issue(self, issue_number: int, body: str) -> None:
        if not self._gh_bin:
            raise RuntimeError("GitHub CLI (gh) is not installed")
        cmd = [self._gh_bin, "issue", "comment", str(issue_number), "--repo", self.repo, "--body", body]
        self._run_gh_command(cmd, f"issue comment #{issue_number}")

    def _edit_labels_via_gh_issue(self, issue_number: int, labels: list[str], previous_labels: list[str]) -> None:
        if not self._gh_bin:
            raise RuntimeError("GitHub CLI (gh) is not installed")
        cmd = [self._gh_bin, "issue", "edit", str(issue_number), "--repo", self.repo]
        for label in labels:
            cmd.extend(["--add-label", label])
        for label in previous_labels:
            if label and label not in labels:
                cmd.extend(["--remove-label", label])
        self._run_gh_command(cmd, f"issue edit #{issue_number}")

    def _run_gh_command(self, cmd: list[str], context: str) -> None:
        env = os.environ.copy()
        env.setdefault("CI", "1")
        env.setdefault("GH_PROMPT_DISABLED", "1")
        for key in (
            "GITHUB_TOKEN",
            "GH_TOKEN",
            "GH_ENTERPRISE_TOKEN",
            "GITHUB_ENTERPRISE_TOKEN",
        ):
            env.pop(key, None)
        try:
            cp = subprocess.run(
                cmd,
                capture_output=True,
                timeout=self.timeout_seconds,
                check=False,
                env=env,
            )
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(f"gh {context} timeout after {self.timeout_seconds}s") from exc
        if cp.returncode != 0:
            err = (cp.stderr or cp.stdout or b"").decode("utf-8", errors="replace")
            raise RuntimeError(f"gh {context} failed ({cp.returncode}): {err}")

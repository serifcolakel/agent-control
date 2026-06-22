"""GitHub issue tracker adapter for Agent Control."""

from __future__ import annotations

import json
import logging
import urllib.request
from typing import Any

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter


class GitHubTrackerAdapter(TrackerAdapter):
    """Fetch and update GitHub issues as tasks.

    Expects task_source config:
        {
            "type": "github",
            "repo": "owner/repo",
            "token": "<optional GITHUB_TOKEN>"
        }

    The token is read from the source config first, then from the
    GITHUB_TOKEN environment variable.
    """

    def __init__(
        self,
        repo: str,
        token: str = "",
        states: dict[str, Any] | None = None,
    ) -> None:
        self.repo = repo.strip("/")
        self.token = token
        self.states = states or {}
        self.api_base = "https://api.github.com"
        self.headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "agent-control/0.1",
        }
        if self.token:
            self.headers["Authorization"] = f"Bearer {self.token}"

    def _request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> Any:
        url = f"{self.api_base}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            headers=self.headers,
            method=method,
        )
        if data is not None:
            req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body else {}

    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        try:
            issues = self._request(
                "GET",
                f"/repos/{self.repo}/issues?state=open&per_page={limit}&sort=created&direction=asc",
            )
        except Exception as exc:
            logging.warning("GitHub tracker: failed to fetch issues for %s: %s", self.repo, exc)
            return []

        tasks: list[Task] = []
        for issue in issues:
            if not isinstance(issue, dict) or "pull_request" in issue:
                continue
            number = issue.get("number")
            if number is None:
                continue
            tasks.append(
                Task(
                    id=str(number),
                    identifier=f"{self.repo}#{number}",
                    title=issue.get("title") or f"Issue #{number}",
                    description=issue.get("body") or "",
                    priority=number,
                    state_name="open",
                    url=issue.get("html_url", ""),
                    labels=[label.get("name", "") for label in issue.get("labels", []) if label.get("name")],
                    metadata={"number": number, "node_id": issue.get("node_id")},
                )
            )
        return tasks

    def move_to_in_progress(self, task: Task) -> None:
        pass

    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        body = (result.raw_output or result.summary or "").strip()
        if not body:
            return
        number = task.metadata.get("number") if task.metadata else None
        if not number:
            return
        try:
            self._request(
                "POST",
                f"/repos/{self.repo}/issues/{number}/comments",
                {"body": f"**Agent handoff**\n\n{body[:5000]}"},
            )
        except Exception as exc:
            logging.warning("GitHub tracker: failed to post handoff comment: %s", exc)

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        number = task.metadata.get("number") if task.metadata else None
        if not number:
            return
        if result.status in {"success", "completed"}:
            try:
                self._request(
                    "PATCH",
                    f"/repos/{self.repo}/issues/{number}",
                    {"state": "closed"},
                )
            except Exception as exc:
                logging.warning("GitHub tracker: failed to close issue %s: %s", number, exc)
            return

        body = (result.summary or result.raw_output or "").strip()
        if not body:
            return
        try:
            self._request(
                "POST",
                f"/repos/{self.repo}/issues/{number}/comments",
                {"body": f"**Agent result: {result.status}**\n\n{body[:5000]}"},
            )
        except Exception as exc:
            logging.warning("GitHub tracker: failed to post result comment: %s", exc)

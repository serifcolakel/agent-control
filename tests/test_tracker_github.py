"""Tests for the GitHub tracker adapter."""

from unittest.mock import MagicMock, patch

import pytest

from engine.tracker_github import GitHubTrackerAdapter


@pytest.fixture
def adapter() -> GitHubTrackerAdapter:
    return GitHubTrackerAdapter(repo="owner/repo", token="test-token")


class TestFetchReadyTasks:
    def test_filters_out_pull_requests(self, adapter: GitHubTrackerAdapter) -> None:
        issues = [
            {"number": 1, "title": "Bug", "body": "details", "html_url": "https://github.com/owner/repo/issues/1", "labels": []},
            {"number": 2, "title": "PR", "body": "pr details", "html_url": "https://github.com/owner/repo/pulls/2", "pull_request": {}, "labels": []},
        ]
        with patch.object(adapter, "_request", return_value=issues):
            tasks = adapter.fetch_ready_tasks(limit=10)
        assert len(tasks) == 1
        assert tasks[0].id == "1"
        assert tasks[0].identifier == "owner/repo#1"

    def test_returns_empty_on_api_error(self, adapter: GitHubTrackerAdapter) -> None:
        with patch.object(adapter, "_request", side_effect=Exception("network error")):
            tasks = adapter.fetch_ready_tasks(limit=10)
        assert tasks == []

    def test_skips_entries_without_number(self, adapter: GitHubTrackerAdapter) -> None:
        issues = [
            {"title": "Malformed", "body": "", "html_url": "", "labels": []},
            {"number": 5, "title": "Valid", "body": "", "html_url": "", "labels": []},
        ]
        with patch.object(adapter, "_request", return_value=issues):
            tasks = adapter.fetch_ready_tasks(limit=10)
        assert len(tasks) == 1
        assert tasks[0].id == "5"


class TestMoveAfterResult:
    def test_closes_issue_on_success(self, adapter: GitHubTrackerAdapter) -> None:
        task = MagicMock()
        task.metadata = {"number": 42}
        result = MagicMock()
        result.status = "success"
        result.summary = "Done"
        result.raw_output = ""
        with patch.object(adapter, "_request") as mock_request:
            adapter.move_after_result(task, result)
        mock_request.assert_called_once_with("PATCH", "/repos/owner/repo/issues/42", {"state": "closed"})

    def test_comments_on_blocked(self, adapter: GitHubTrackerAdapter) -> None:
        task = MagicMock()
        task.metadata = {"number": 7}
        result = MagicMock()
        result.status = "blocked"
        result.summary = "Missing token"
        result.raw_output = ""
        with patch.object(adapter, "_request") as mock_request:
            adapter.publish_handoff(task, result)
        mock_request.assert_called_once()
        call_args = mock_request.call_args
        assert call_args[0][0] == "POST"
        assert "comments" in call_args[0][1]
        assert "Missing token" in call_args[0][2]["body"]

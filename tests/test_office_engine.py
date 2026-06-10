from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine.office_engine import OfficeEngine


class TestParseDbState:
    def test_no_db_path_returns_default_state(self):
        result = OfficeEngine.parse_db_state(None, "test-agent", True, {})
        assert result["status"] == "Standby"
        assert result["room"] == "Home"
        assert result["task"] == "Awaiting next directive"

    @patch("engine.office_engine.sqlite3.connect")
    def test_db_exists_no_events_returns_standby(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchone.return_value = None
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Standby"

    @patch("engine.office_engine.sqlite3.connect")
    def test_inactive_no_events_returns_offline(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchone.return_value = None
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", False, {})

        assert result["status"] == "Offline"
        assert result["room"] == "Lobby"

    @patch("engine.office_engine.sqlite3.connect")
    def test_task_start_event_sets_working(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn

        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_start",
            "task_identifier": "TASK-001",
            "task_title": "Do the thing",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Working"
        assert result["room"] == "Office"
        assert result["task_id"] == "TASK-001"
        assert result["task"] == "Do the thing"

    @patch("engine.office_engine.sqlite3.connect")
    def test_task_done_event_sets_idle(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn

        old_timestamp = "2020-01-01T00:00:00+00:00"
        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_done",
            "task_identifier": "TASK-001",
            "task_title": "",
            "created_at": old_timestamp,
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Idle"

    @patch("engine.office_engine.sqlite3.connect")
    def test_task_blocked_event(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn

        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_blocked",
            "task_identifier": "TASK-001",
            "task_title": "Blocked on review",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Blocked"
        assert result["room"] == "Queue"

    @patch("engine.office_engine.sqlite3.connect")
    def test_task_failed_event(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn

        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_failed",
            "task_identifier": "TASK-001",
            "task_title": "Failed due to timeout",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Error"
        assert result["room"] == "Queue"

    @patch("engine.office_engine.sqlite3.connect")
    def test_idle_or_cycle_start_event(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        old_timestamp = "2020-01-01T00:00:00+00:00"

        for event_type in ("idle", "cycle_start"):
            mock_conn.execute.return_value.fetchone.return_value = {
                "event_type": event_type,
                "task_identifier": None,
                "task_title": None,
                "created_at": old_timestamp,
            }
            mock_conn.execute.return_value.fetchall.return_value = []

            db_path = "/fake/path/state.db"
            with patch.object(Path, "exists", return_value=True):
                result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

            assert result["status"] == "Idle"

    @patch("engine.office_engine.sqlite3.connect")
    def test_recent_history_from_runs(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchone.return_value = None
        mock_conn.execute.return_value.fetchall.return_value = []
        recent_rows = [
            {"task_identifier": "TASK-001", "status": "completed", "summary": "Done", "finished_at": None},
            {"task_identifier": "TASK-002", "status": "success", "summary": "OK", "finished_at": None},
            {"task_identifier": "TASK-003", "status": "failed", "summary": "Oops", "finished_at": None},
        ]

        def execute_side_effect(sql, params=None):
            mock = MagicMock()
            if "FROM runs" in sql:
                mock.fetchall.return_value = recent_rows
                mock.fetchone.return_value = None
            elif "FROM agent_events" in sql:
                if "ORDER BY id DESC LIMIT 1" in sql:
                    mock.fetchone.return_value = None
                else:
                    mock.fetchall.return_value = []
            return mock

        mock_conn.execute.side_effect = execute_side_effect

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert "TASK-001" in result["history"]
        assert "TASK-002" in result["history"]
        assert "TASK-003" not in result["history"]

    @patch("engine.office_engine.sqlite3.connect")
    def test_recently_active_standby_becomes_ready(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_done",
            "task_identifier": "TASK-001",
            "task_title": "",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})

        assert result["status"] == "Ready"
        assert result["room"] == "Lobby"

    @patch("engine.office_engine.sqlite3.connect")
    def test_inactive_overrides_standby_to_offline(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchone.return_value = None
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", False, {})

        assert result["status"] == "Offline"

    @patch("engine.office_engine.sqlite3.connect")
    def test_custom_rooms_used(self, mock_connect):
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn

        rooms = {"working": "War Room", "idle": "Lounge", "waiting": "Penalty Box"}

        mock_conn.execute.return_value.fetchone.return_value = {
            "event_type": "task_start",
            "task_identifier": "TASK-001",
            "task_title": "Mission Critical",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        mock_conn.execute.return_value.fetchall.return_value = []

        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            result = OfficeEngine.parse_db_state(db_path, "test-agent", True, rooms)

        assert result["room"] == "War Room"

    def test_db_exception_returns_default_state(self):
        db_path = "/fake/path/state.db"
        with patch.object(Path, "exists", return_value=True):
            with patch("engine.office_engine.sqlite3.connect", side_effect=Exception("DB error")):
                result = OfficeEngine.parse_db_state(db_path, "test-agent", True, {})
        assert result["status"] == "Standby"


class TestParseLog:
    def test_empty_content(self):
        result = OfficeEngine.parse_log("", True, {})
        assert result["status"] == "Standby"

    def test_not_active_returns_offline(self):
        result = OfficeEngine.parse_log("some content", False, {})
        assert result["status"] == "Offline"
        assert result["room"] == "Lobby"

    def test_completed_tasks_in_history(self):
        content = """Task TASK-001 completed with status=completed
        Task TASK-002 completed with status=success
        Task TASK-003 → status=completed
        Some other line"""
        result = OfficeEngine.parse_log(content, True, {})
        assert "TASK-001" in result["history"]
        assert "TASK-002" in result["history"]
        assert "TASK-003" in result["history"]

    def test_processing_task_sets_working(self):
        content = """Task TEST-001 completed with status=completed
        [2024-01-01] Processing ANALYZE-001 (Analyzing data)"""
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Working"
        assert result["task_id"] == "ANALYZE-001"
        assert result["task"] == "Analyzing data"

    def test_cli_command_sets_executing(self):
        content = """[2024-01-01] Processing CODE-001 (Write code)
        CLI provider command started for CODE-001: /usr/bin/python3 runner.py ..."""
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Executing"
        assert result["room"] == "Codex / Node"
        assert result["task_id"] == "CODE-001"

    def test_processing_without_cli_does_not_set_executing(self):
        content = """[2024-01-01] Processing ANALYZE-001 (Analysis)"""
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Working"
        assert result["room"] == "Office"

    def test_cli_after_done_not_active(self):
        content = """CLI provider command started for DONE-002: ...
        Task DONE-001 completed with status=completed"""
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Standby"

    def test_log_lines_included(self):
        content = "line1\nline2\nline3"
        result = OfficeEngine.parse_log(content, True, {})
        assert len(result["logs"]) == 3

    def test_processing_alternative_patterns(self):
        content = "Processing task DATA-001 (Data collection)"
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Working"
        assert result["task_id"] == "DATA-001"

    def test_processing_alternative_pattern2(self):
        content = "Processing ANALYZE-002 (Deep analysis)"
        result = OfficeEngine.parse_log(content, True, {})
        assert result["status"] == "Working"
        assert result["task_id"] == "ANALYZE-002"

    def test_log_strips_empty_lines(self):
        content = "\n\nfoo\n\nbar\n\n"
        result = OfficeEngine.parse_log(content, True, {})
        assert result["logs"] == ["foo", "bar"]

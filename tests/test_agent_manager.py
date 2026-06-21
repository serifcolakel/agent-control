from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine.agent_manager import AgentManager


AGENT_FIXTURE = {
    "id": "test-agent",
    "role": "Test Agent",
    "emoji": "🤖",
    "color": "#6366f1",
    "log": "",
    "db": "",
    "lock": "",
    "plist": "",
    "label": "com.agentctrl.test-agent",
    "rooms": {},
    "command": ["/usr/bin/python3", "runner.py", "--agent", "test-agent"],
}


@pytest.fixture
def agent_manager(tmp_path):
    config_path = tmp_path / "registry.json"
    config_path.write_text("{}", encoding="utf-8")

    with patch("engine.agent_manager.dashboard_agents") as mock_da:
        mock_da.return_value = [AGENT_FIXTURE]
        am = AgentManager(config_path, tmp_path)
        am.agents = [AGENT_FIXTURE]
        yield am


class TestResolveExistingPath:
    def test_finds_first_existing(self, tmp_path):
        first = tmp_path / "exists.txt"
        first.write_text("ok", encoding="utf-8")
        second = tmp_path / "missing.txt"

        result = AgentManager._resolve_existing_path([str(second), str(first), str(tmp_path / "nope.txt")])
        assert result == first

    def test_returns_none_when_none_exist(self):
        result = AgentManager._resolve_existing_path(["/nonexistent/a", "/nonexistent/b"])
        assert result is None

    def test_expands_user(self):
        with patch.object(Path, "expanduser", return_value=Path("/tmp/test_expanded")):
            with patch.object(Path, "exists", return_value=True):
                result = AgentManager._resolve_existing_path(["~/test"])
                assert str(result) == "/tmp/test_expanded"

    def test_skips_empty_candidates(self):
        result = AgentManager._resolve_existing_path(["", None, "/nonexistent"])
        assert result is None


class TestLabelRunningMap:
    @patch("engine.agent_manager.get_managed_services")
    def test_maps_running_services(self, mock_gms):
        mock_gms.return_value = [
            {"name": "com.agentctrl.agent-a", "pid": "12345"},
            {"name": "com.agentctrl.agent-b", "pid": "-"},
            {"name": "com.agentctrl.agent-c", "pid": "67890"},
        ]
        result = AgentManager._label_running_map()
        assert result == {
            "com.agentctrl.agent-a": True,
            "com.agentctrl.agent-b": False,
            "com.agentctrl.agent-c": True,
        }

    @patch("engine.agent_manager.get_managed_services")
    def test_empty_services(self, mock_gms):
        mock_gms.return_value = []
        assert AgentManager._label_running_map() == {}

    @patch("engine.agent_manager.get_managed_services")
    def test_handles_missing_pid_key(self, mock_gms):
        mock_gms.return_value = [{"name": "com.agentctrl.test"}]
        result = AgentManager._label_running_map()
        assert result["com.agentctrl.test"] is False


class TestClearAgentRuntimeDir:
    def test_clears_runtime_directory(self, tmp_path):
        agent_dir = tmp_path / "data" / "agents" / "test-agent"
        agent_dir.mkdir(parents=True)

        (agent_dir / "state.db").write_text("data", encoding="utf-8")
        (agent_dir / "subdir").mkdir()
        (agent_dir / "subdir" / "file.txt").write_text("data", encoding="utf-8")

        result = AgentManager._clear_agent_runtime_dir("test-agent", tmp_path)
        assert result["ok"] is True
        assert result["removed"] == 2
        assert agent_dir.exists()

    def test_raises_on_empty_agent_id(self, tmp_path):
        with pytest.raises(ValueError, match="agent_id is required"):
            AgentManager._clear_agent_runtime_dir("", tmp_path)

    def test_raises_on_unexpected_path(self, tmp_path):
        with pytest.raises(ValueError, match="unexpected runtime path"):
            AgentManager._clear_agent_runtime_dir("../malicious", tmp_path)


class TestGetAllStates:
    def test_offline_when_not_active(self, agent_manager):
        with patch("engine.agent_manager.get_managed_services", return_value=[]):
            states = agent_manager.get_all_states()
        assert len(states) == 1
        assert states[0]["id"] == "test-agent"
        assert states[0]["active"] is False
        assert states[0]["status"] in ("Offline", "Standby")

    def test_includes_state_keys(self, agent_manager):
        with patch("engine.agent_manager.get_managed_services", return_value=[]):
            states = agent_manager.get_all_states()
        state = states[0]
        for key in ("id", "role", "emoji", "color", "active", "status", "room", "task", "history", "logs"):
            assert key in state

    def test_active_service_sets_running_label(self, agent_manager):
        agent_manager.agents[0]["label"] = "com.agentctrl.test-agent"
        with patch("engine.agent_manager.get_managed_services", return_value=[
            {"name": "com.agentctrl.test-agent", "pid": "12345"},
        ]):
            states = agent_manager.get_all_states()
        assert states[0]["active"] is True

    def test_uses_log_when_db_standby(self, agent_manager, tmp_path):
        agent_manager.agents[0]["label"] = "com.agentctrl.test-agent"
        log_file = tmp_path / "test-agent.log"
        log_file.write_text("[2024-01-01] Processing TASK-001 (Testing)", encoding="utf-8")
        agent_manager.agents[0]["log"] = str(log_file)

        with patch("engine.agent_manager.get_managed_services", return_value=[
            {"name": "com.agentctrl.test-agent", "pid": "12345"},
        ]):
            states = agent_manager.get_all_states()
        assert states[0]["status"] in ("Working", "Standby", "Executing")


class TestPerformAction:
    def test_agent_not_found(self, agent_manager):
        result = agent_manager.perform_action("nonexistent", "stop")
        assert result == {"error": "NotFound"}

    def test_stop_action(self, agent_manager):
        agent_manager.agents[0]["plist"] = "/tmp/test.plist"
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.bootout") as mock_bootout:
                with patch("engine.agent_manager.Path.exists", return_value=False):
                    with patch("engine.agent_manager.send_telegram_message"):
                        result = agent_manager.perform_action("test-agent", "stop")

        assert result == {"ok": True}
        mock_bootout.assert_called_once_with("com.agentctrl.test-agent")

    def test_start_with_plist(self, agent_manager):
        agent_manager.agents[0]["plist"] = "/tmp/test.plist"
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_cfg.plist_path = "/tmp/test.plist"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.Path.exists", return_value=False):
                with patch("engine.agent_manager.Path.unlink"):
                    with patch("engine.agent_manager.render_plist", return_value="<plist/>"):
                        with patch("engine.agent_manager.write_plist") as mock_wp:
                            with patch("engine.agent_manager.bootstrap") as mock_bs:
                                with patch("engine.agent_manager.send_telegram_message"):
                                    result = agent_manager.perform_action("test-agent", "start")

        assert result == {"ok": True}
        mock_wp.assert_called_once()
        mock_bs.assert_called_once()

    def test_start_without_plist(self, agent_manager):
        agent_manager.agents[0]["plist"] = ""
        agent_manager.agents[0]["command"] = ["/usr/bin/python3", "runner.py", "--agent", "test-agent"]

        with patch("engine.agent_manager.subprocess.Popen") as mock_popen:
            with patch("engine.agent_manager.Path.exists", return_value=False):
                with patch("engine.agent_manager.send_telegram_message"):
                    result = agent_manager.perform_action("test-agent", "start")

        assert result == {"ok": True}
        mock_popen.assert_called_once()

    def test_restart_with_plist(self, agent_manager):
        agent_manager.agents[0]["plist"] = "/tmp/test.plist"
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_cfg.plist_path = "/tmp/test.plist"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.bootout") as mock_bo:
                with patch("engine.agent_manager.Path.exists", return_value=False):
                    with patch("engine.agent_manager.Path.unlink"):
                        with patch("engine.agent_manager.render_plist", return_value="<plist/>"):
                            with patch("engine.agent_manager.write_plist") as mock_wp:
                                with patch("engine.agent_manager.bootstrap") as mock_bs:
                                    with patch("engine.agent_manager.send_telegram_message"):
                                        result = agent_manager.perform_action("test-agent", "restart")

        assert result == {"ok": True}
        mock_bo.assert_called_once()
        mock_wp.assert_called_once()
        mock_bs.assert_called_once()

    def test_install_action(self, agent_manager):
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_cfg.plist_path = "/tmp/test.plist"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.write_plist") as mock_wp:
                with patch("engine.agent_manager.bootstrap") as mock_bs:
                    with patch("engine.agent_manager.send_telegram_message"):
                        result = agent_manager.perform_action("test-agent", "install")

        assert result == {"ok": True}
        mock_wp.assert_called_once()
        mock_bs.assert_called_once()

    def test_uninstall_action(self, agent_manager):
        agent_manager.agents[0]["lock"] = "/tmp/test.lock"
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_cfg.plist_path = "/tmp/test.plist"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.bootout") as mock_bo:
                with patch("engine.agent_manager.Path.unlink"):
                    with patch("engine.agent_manager.Path.exists", return_value=True):
                        with patch("engine.agent_manager.send_telegram_message"):
                            result = agent_manager.perform_action("test-agent", "uninstall")

        assert result == {"ok": True}
        mock_bo.assert_called_once()

    def test_run_once_action(self, agent_manager):
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.id = "test-agent"
            mock_cfg.runner_path = "runner.py"
            mock_cfg.python_bin = "/usr/bin/python3"
            mock_cfg.runtime = {}
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.subprocess.Popen") as mock_popen:
                with patch("engine.agent_manager.Path.exists", return_value=False):
                    with patch("engine.agent_manager.send_telegram_message"):
                        result = agent_manager.perform_action("test-agent", "run_once")

        assert result == {"ok": True}
        mock_popen.assert_called_once()

    def test_clear_cooldown_action(self, agent_manager):
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.id = "test-agent"
            mock_cfg.db_path = ":memory:"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.sqlite3.connect") as mock_conn:
                mock_conn.return_value.__enter__.return_value = mock_conn
                result = agent_manager.perform_action("test-agent", "clear_cooldown")

        assert result["ok"] is True

    def test_clear_cooldown_with_task_id(self, agent_manager):
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.id = "test-agent"
            mock_cfg.db_path = ":memory:"
            mock_lac.return_value = mock_cfg

            with patch("engine.agent_manager.sqlite3.connect") as mock_conn:
                mock_conn.return_value.__enter__.return_value = mock_conn
                result = agent_manager.perform_action("test-agent", "clear_cooldown", {"task_id": "TASK-001"})

        assert result["ok"] is True
        assert result["task_id"] == "TASK-001"

    def test_invalid_action(self, agent_manager):
        result = agent_manager.perform_action("test-agent", "fly_to_moon")
        assert result == {"error": "Invalid"}

    def test_exception_returns_error(self, agent_manager):
        with patch("engine.agent_manager.load_agent_config", side_effect=Exception("boom")):
            result = agent_manager.perform_action("test-agent", "stop")
        assert "error" in result
        assert "boom" in result["error"]

    def test_clear_agent_runtime(self, agent_manager):
        agent_manager.agents[0]["lock"] = "/tmp/test.lock"
        with patch("engine.agent_manager.load_agent_config") as mock_lac:
            mock_cfg = MagicMock()
            mock_cfg.launchd_label = "com.agentctrl.test-agent"
            mock_cfg.plist_path = "/tmp/test.plist"
            mock_lac.return_value = mock_cfg

            with patch.object(AgentManager, "_clear_agent_runtime_dir") as mock_clear:
                mock_clear.return_value = {"ok": True, "removed": 5, "path": "/tmp/cleared"}
                with patch("engine.agent_manager.Path.exists", return_value=True):
                    with patch("engine.agent_manager.Path.unlink"):
                        with patch("engine.agent_manager.bootout"):
                            with patch("engine.agent_manager.send_telegram_message"):
                                result = agent_manager.perform_action("test-agent", "clear_agent_runtime")

        assert result["ok"] is True
        assert result["removed"] == 5
        mock_clear.assert_called_once()

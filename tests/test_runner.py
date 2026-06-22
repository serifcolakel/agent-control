"""Tests for runner loop behavior."""

from unittest.mock import MagicMock, patch

import pytest

from engine.config import AgentConfig
from runner import run_agent


@pytest.fixture
def base_cfg() -> AgentConfig:
    return AgentConfig(
        id="test-agent",
        role="Tester",
        emoji="🤖",
        color="#81ecff",
        enabled=True,
        agent_type="analyst",
        provider="noop",
        model="",
        timeout_seconds=120,
        max_tasks_per_cycle=5,
        cooldown_minutes_on_failure=20,
        skills=[],
        task_source={"type": "none"},
        states={},
        runtime={},
        rooms={},
        start_interval_seconds=60,
    )


class TestRunAgentLoop:
    def test_uses_start_interval_after_task_processed(self, base_cfg: AgentConfig) -> None:
        orchestrator = MagicMock()
        orchestrator.run_cycle.side_effect = [1, KeyboardInterrupt]
        lock = MagicMock()
        memory = MagicMock()

        with patch("runner._setup_agent_env"):
            with patch("runner._build_orchestrator_components", return_value=(lock, memory, orchestrator)):
                with patch("runner._execute_preflight_check", return_value=True):
                    with patch("runner.time.sleep") as mock_sleep:
                        with pytest.raises(KeyboardInterrupt):
                            run_agent(base_cfg)

        assert mock_sleep.call_count == 1
        assert mock_sleep.call_args[0][0] == 60

    def test_zero_interval_falls_back_to_default_poll_interval(self, base_cfg: AgentConfig) -> None:
        base_cfg.start_interval_seconds = 0
        orchestrator = MagicMock()
        orchestrator.run_cycle.side_effect = [0, KeyboardInterrupt]
        lock = MagicMock()
        memory = MagicMock()

        with patch("runner._setup_agent_env"):
            with patch("runner._build_orchestrator_components", return_value=(lock, memory, orchestrator)):
                with patch("runner._execute_preflight_check", return_value=True):
                    with patch("runner.time.sleep") as mock_sleep:
                        with pytest.raises(KeyboardInterrupt):
                            run_agent(base_cfg)

        assert mock_sleep.call_count == 1
        assert mock_sleep.call_args[0][0] == 60

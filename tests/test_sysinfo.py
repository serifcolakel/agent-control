"""Tests for sysinfo module."""

from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine import sysinfo


@pytest.fixture(autouse=True)
def clear_sysinfo_cache() -> None:
    sysinfo.invalidate_services_cache()


class TestGetManagedServices:
    def test_returns_empty_on_unsupported_os(self) -> None:
        with patch("engine.sysinfo.platform.system", return_value="FreeBSD"):
            services = sysinfo.get_managed_services()
        assert services == []

    def test_skips_unmatched_services_on_darwin(self) -> None:
        output = "PID\tStatus\tLabel\n123\t0\tcom.agentctrl.test\n456\t0\tcom.other.service"
        with patch("engine.sysinfo.platform.system", return_value="Darwin"):
            with patch("engine.sysinfo.subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(stdout=output)
                services = sysinfo.get_managed_services()
        assert len(services) == 1
        assert services[0]["name"] == "com.agentctrl.test"

    def test_parses_systemd_on_linux(self) -> None:
        systemd_output = "agentctrl-dev.service loaded active running Agent Control - dev\nagentctrl-analyst.timer loaded active waiting Agent Control - analyst timer"
        with patch("engine.sysinfo.platform.system", return_value="Linux"):
            with patch("engine.sysinfo.subprocess.run") as mock_run:
                mock_run.side_effect = [
                    MagicMock(stdout=systemd_output),
                    MagicMock(stdout="MainPID=12345")
                ]
                services = sysinfo.get_managed_services()
        assert len(services) == 2
        assert any(s["name"] == "com.agentctrl.dev" and s["pid"] == "12345" for s in services)
        assert any(s["name"] == "com.agentctrl.analyst" and s["pid"] == "-" for s in services)

    def test_parses_schtasks_on_windows(self) -> None:
        schtasks_output = '"TaskName","Next Run Time","Status"\n"\\AgentCtrl_dev","N/A","Running"\n"\\AgentCtrl_analyst","N/A","Ready"'
        with patch("engine.sysinfo.platform.system", return_value="Windows"):
            with patch("engine.sysinfo.subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(stdout=schtasks_output)
                services = sysinfo.get_managed_services()
        assert len(services) == 2
        assert any(s["name"] == "com.agentctrl.dev" and s["pid"] == "1" for s in services)
        assert any(s["name"] == "com.agentctrl.analyst" and s["pid"] == "-" for s in services)


class TestGetSystemInfo:
    def test_processes_on_linux_parses_ps(self) -> None:
        ps_output = "USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\nuser      39744  0.9  0.2  4086208  40960 s000  S    19:00   0:01 python3 runner.py --agent dev"
        with patch("engine.sysinfo.platform.system", return_value="Linux"):
            with patch("engine.sysinfo.subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(stdout=ps_output)
                info = sysinfo.get_system_info(project_root=Path("/tmp"))
        assert len(info["processes"]) == 1
        assert info["processes"][0]["cmd"] == "python3 runner.py --agent dev"
        assert info["processes"][0]["pid"] == "39744"

    def test_parses_windows_tasklist(self) -> None:
        csv = '"runner.py","1234","Console","1","1,024 K"\n"opencode.exe","5678","Console","1","2,048 K"\n"notepad.exe","9999","Console","1","4,096 K"'
        with patch("engine.sysinfo.platform.system", return_value="Windows"):
            with patch("engine.sysinfo.subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(stdout=csv)
                info = sysinfo.get_system_info(project_root=Path("/tmp"))
        assert len(info["processes"]) == 1
        assert info["opencode_active"] is True
        assert info["processes"][0]["cmd"] == "runner.py"
        assert info["processes"][0]["mem"] == 1.0

"""Tests for sysinfo module."""

from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine import sysinfo


@pytest.fixture(autouse=True)
def clear_sysinfo_cache() -> None:
    sysinfo.invalidate_services_cache()


class TestGetManagedServices:
    def test_returns_empty_on_non_darwin(self) -> None:
        with patch("engine.sysinfo.platform.system", return_value="Windows"):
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


class TestGetSystemInfo:
    def test_processes_empty_on_linux(self) -> None:
        with patch("engine.sysinfo.platform.system", return_value="Linux"):
            info = sysinfo.get_system_info(project_root=Path("/tmp"))
        assert info["processes"] == []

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

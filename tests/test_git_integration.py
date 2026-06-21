from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine.control_plane import ControlPlane
from engine.routes import handle_post_git_clone_sync


class TestGitIntegration:
    def test_upsert_agent_stores_git_config(self, tmp_path):
        registry_path = tmp_path / "registry.json"
        cp = ControlPlane(registry_path, tmp_path)
        
        payload = {
            "id": "git-agent",
            "role": "Git Developer",
            "git_config": {
                "repo": "git@github.com:test/repo.git",
                "branch": "feature-branch",
                "target_dir": "data/agents/git-agent/custom-workspace"
            }
        }
        
        agent = cp.upsert_agent(payload)
        
        assert agent["git_config"]["repo"] == "git@github.com:test/repo.git"
        assert agent["git_config"]["branch"] == "feature-branch"
        assert agent["git_config"]["target_dir"] == "data/agents/git-agent/custom-workspace"

    @patch("engine.git_utils.clone_and_checkout_repo")
    def test_handle_post_git_clone_sync_success(self, mock_clone_checkout):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        mock_control_plane.project_root = Path("/fake/root")
        
        mock_handler._read_json.return_value = {
            "agent_id": "test-git-agent",
            "repo": "git@github.com:test/repo.git",
            "branch": "main",
            "target_dir": "custom-workspace"
        }
        
        mock_clone_checkout.return_value = {
            "ok": True,
            "resolved_path": "/fake/root/custom-workspace"
        }
        
        handle_post_git_clone_sync(mock_handler, mock_control_plane)
        
        mock_clone_checkout.assert_called_once_with(
            "git@github.com:test/repo.git",
            "main",
            "/fake/root/custom-workspace"
        )
        
        mock_handler._send_json.assert_called_once_with({
            "ok": True,
            "resolved_path": "custom-workspace"
        })

    @patch("engine.git_utils.clone_and_checkout_repo")
    def test_handle_post_git_clone_sync_missing_params(self, mock_clone_checkout):
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        
        mock_handler._read_json.return_value = {
            "agent_id": "test-git-agent",
            "repo": ""
        }
        
        handle_post_git_clone_sync(mock_handler, mock_control_plane)
        
        mock_handler._send_json.assert_called_once()
        sent_data = mock_handler._send_json.call_args[0][0]
        assert not sent_data["ok"]
        assert "repo (repository URL) is required" in sent_data["error"]

    @patch("engine.git_utils.clone_and_checkout_repo")
    def test_upsert_agent_triggers_auto_clone_success(self, mock_clone_checkout, tmp_path):
        registry_path = tmp_path / "registry.json"
        cp = ControlPlane(registry_path, tmp_path)
        
        mock_clone_checkout.return_value = {
            "ok": True,
            "resolved_path": str(tmp_path / "data/agents/git-agent/workspace")
        }
        
        payload = {
            "id": "git-agent",
            "role": "Git Developer",
            "runtime": {
                "working_dir": "[Clone from Git...]",
                "env": {
                    "TARGET_REPO_DIR": ""
                }
            },
            "git_config": {
                "repo": "git@github.com:test/repo.git",
                "branch": "feature-branch",
                "target_dir": ""
            }
        }
        
        agent = cp.upsert_agent(payload)
        
        mock_clone_checkout.assert_called_once_with(
            "git@github.com:test/repo.git",
            "feature-branch",
            str(tmp_path / "data/agents/git-agent/workspace")
        )
        
        assert agent["runtime"]["working_dir"] == "data/agents/git-agent/workspace"
        assert agent["git_config"]["target_dir"] == "data/agents/git-agent/workspace"
        assert agent["runtime"]["env"]["TARGET_REPO_DIR"] == "data/agents/git-agent/workspace"

    @patch("engine.git_utils.clone_and_checkout_repo")
    def test_upsert_agent_triggers_auto_clone_failure(self, mock_clone_checkout, tmp_path):
        registry_path = tmp_path / "registry.json"
        cp = ControlPlane(registry_path, tmp_path)
        
        mock_clone_checkout.return_value = {
            "ok": False,
            "error": "Failed to clone repository"
        }
        
        payload = {
            "id": "git-agent",
            "role": "Git Developer",
            "runtime": {
                "working_dir": "[Clone from Git...]",
                "env": {}
            },
            "git_config": {
                "repo": "git@github.com:test/repo.git",
                "branch": "feature-branch",
                "target_dir": ""
            }
        }
        
        agent = cp.upsert_agent(payload)
        
        mock_clone_checkout.assert_called_once()
        assert agent["runtime"]["working_dir"] == "[Clone from Git...]"

    @patch("engine.git_utils.current_branch")
    @patch("engine.git_utils.get_remote_url")
    @patch("engine.routes._get_registered_projects")
    @patch("engine.routes._save_registered_projects")
    @patch("pathlib.Path.exists")
    @patch("pathlib.Path.is_dir")
    def test_handle_get_git_projects(self, mock_is_dir, mock_exists, mock_save, mock_get_projects, mock_get_remote, mock_current_branch):
        from engine.routes import handle_get_git_projects
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        mock_control_plane.project_root = Path("/fake/root")

        mock_get_projects.return_value = [
            {
                "name": "project-x",
                "repo": "git@github.com:test/project-x.git",
                "branch": "main",
                "path": "/fake/root/data/clones/project-x"
            }
        ]
        mock_exists.return_value = True
        mock_is_dir.return_value = True

        mock_get_remote.return_value = "git@github.com:test/project-x.git"
        mock_current_branch.return_value = "main"

        handle_get_git_projects(mock_handler, mock_control_plane)

        mock_handler._send_json.assert_called_once()
        sent_data = mock_handler._send_json.call_args[0][0]
        assert sent_data["ok"]
        assert len(sent_data["projects"]) == 1
        assert sent_data["projects"][0]["name"] == "project-x"
        assert sent_data["projects"][0]["repo"] == "git@github.com:test/project-x.git"
        assert sent_data["projects"][0]["branch"] == "main"
        assert sent_data["projects"][0]["path"] == "/fake/root/data/clones/project-x"

    @patch("engine.routes._get_registered_projects")
    @patch("engine.routes._save_registered_projects")
    @patch("engine.git_utils.clone_and_checkout_repo")
    def test_handle_post_git_project_success(self, mock_clone, mock_save, mock_get_projects):
        from engine.routes import handle_post_git_project
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        mock_control_plane.project_root = Path("/fake/root")

        mock_handler._read_json.return_value = {
            "repo": "git@github.com:test/repo.git",
            "branch": "main",
            "path": "/fake/root/data/clones/my-cloned-repo"
        }

        mock_clone.return_value = {
            "ok": True,
            "resolved_path": "/fake/root/data/clones/my-cloned-repo"
        }
        mock_get_projects.return_value = []

        handle_post_git_project(mock_handler, mock_control_plane)

        mock_clone.assert_called_once_with(
            "git@github.com:test/repo.git",
            "main",
            "/fake/root/data/clones/my-cloned-repo"
        )
        mock_handler._send_json.assert_called_once()
        sent_data = mock_handler._send_json.call_args[0][0]
        assert sent_data["ok"]
        assert sent_data["resolved_path"] == "/fake/root/data/clones/my-cloned-repo"

    def test_handle_post_git_project_validation(self):
        from engine.routes import handle_post_git_project
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()

        mock_handler._read_json.return_value = {
            "repo": "git@github.com:test/repo.git",
            "branch": "main",
            "path": ""
        }

        handle_post_git_project(mock_handler, mock_control_plane)

        mock_handler._send_json.assert_called_once()
        sent_data = mock_handler._send_json.call_args[0][0]
        assert not sent_data["ok"]
        assert "path (destination folder) is required" in sent_data["error"]

    @patch("engine.routes._get_registered_projects")
    @patch("engine.routes._save_registered_projects")
    @patch("shutil.rmtree")
    @patch("pathlib.Path.exists")
    @patch("pathlib.Path.is_dir")
    def test_handle_delete_git_project(self, mock_is_dir, mock_exists, mock_rmtree, mock_save, mock_get_projects):
        from engine.routes import handle_delete_git_project
        mock_handler = MagicMock()
        mock_control_plane = MagicMock()
        mock_control_plane.project_root = Path("/fake/root")

        mock_get_projects.return_value = [
            {
                "name": "my-cloned-repo",
                "repo": "git@github.com:test/repo.git",
                "branch": "main",
                "path": "/fake/root/data/clones/my-cloned-repo"
            }
        ]
        mock_exists.return_value = True
        mock_is_dir.return_value = True

        handle_delete_git_project(mock_handler, mock_control_plane, "path=/fake/root/data/clones/my-cloned-repo")

        mock_rmtree.assert_called_once_with(Path("/fake/root/data/clones/my-cloned-repo"))
        mock_handler._send_json.assert_called_once_with({"ok": True})

    @patch("engine.git_utils.clone_and_checkout_repo")
    @patch("pathlib.Path.exists")
    def test_ensure_working_directory_clones_when_missing(self, mock_exists, mock_clone):
        from runner import _ensure_working_directory
        from engine.config import AgentConfig
        
        cfg = MagicMock(spec=AgentConfig)
        cfg.id = "test-agent"
        cfg.target_repo_dir = "data/clones/missing-project"
        cfg.working_dir = "."
        cfg.git_config = {
            "repo": "git@github.com:test/repo.git",
            "branch": "main"
        }
        
        mock_exists.return_value = False
        mock_clone.return_value = {"ok": True}
        
        _ensure_working_directory(cfg)
        
        mock_clone.assert_called_once_with(
            "git@github.com:test/repo.git",
            "main",
            str(Path(cfg.target_repo_dir).resolve())
        )

    @patch("pathlib.Path.mkdir")
    @patch("pathlib.Path.exists")
    def test_ensure_working_directory_creates_when_no_git(self, mock_exists, mock_mkdir):
        from runner import _ensure_working_directory
        from engine.config import AgentConfig
        
        cfg = MagicMock(spec=AgentConfig)
        cfg.id = "test-agent"
        cfg.target_repo_dir = "data/clones/missing-project"
        cfg.working_dir = "."
        cfg.git_config = {}
        
        mock_exists.return_value = False
        
        _ensure_working_directory(cfg)
        
        mock_mkdir.assert_called_once_with(parents=True, exist_ok=True)

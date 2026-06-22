"""Tests for skill discovery helpers."""

from pathlib import Path
from unittest.mock import MagicMock

from engine.routes import _discover_skills, handle_get_skills


class TestDiscoverSkills:
    def test_empty_when_no_skill_dirs(self, tmp_path: Path) -> None:
        assert _discover_skills([tmp_path / ".agents" / "skills"]) == []

    def test_discovers_skill_with_description(self, tmp_path: Path) -> None:
        skill_dir = tmp_path / ".agents" / "skills" / "test-skill"
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text("# Test Skill\n\nA helpful skill.", encoding="utf-8")

        skills = _discover_skills([tmp_path / ".agents" / "skills"])

        assert len(skills) == 1
        assert skills[0]["name"] == "test-skill"
        assert "helpful skill" in skills[0]["description"]
        assert skills[0]["path"] == str(skill_dir)

    def test_skips_hidden_and_non_directories(self, tmp_path: Path) -> None:
        skills_root = tmp_path / ".agents" / "skills"
        skills_root.mkdir(parents=True)
        (skills_root / ".hidden").mkdir()
        (skills_root / "not-a-dir.txt").write_text("x", encoding="utf-8")

        assert _discover_skills([skills_root]) == []

    def test_deduplicates_by_name_prefers_first_source(self, tmp_path: Path) -> None:
        first_root = tmp_path / "first" / ".agents" / "skills"
        second_root = tmp_path / "second" / ".agents" / "skills"
        first_skill = first_root / "shared"
        second_skill = second_root / "shared"
        first_skill.mkdir(parents=True)
        second_skill.mkdir(parents=True)
        (first_skill / "SKILL.md").write_text("First version", encoding="utf-8")
        (second_skill / "SKILL.md").write_text("Second version", encoding="utf-8")

        skills = _discover_skills([first_root, second_root])

        assert len(skills) == 1
        assert skills[0]["description"] == "First version"

    def test_strips_yaml_frontmatter(self, tmp_path: Path) -> None:
        skill_dir = tmp_path / ".agents" / "skills" / "frontmatter-skill"
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text(
            "---\nkey: value\n---\n\nReal description here.", encoding="utf-8"
        )

        skills = _discover_skills([tmp_path / ".agents" / "skills"])

        assert skills[0]["description"] == "Real description here."


class TestHandleGetSkills:
    def test_returns_json_items(self, tmp_path: Path) -> None:
        skill_dir = tmp_path / ".agents" / "skills" / "api-skill"
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text("API skill desc.", encoding="utf-8")

        handler = MagicMock()
        handle_get_skills(handler, tmp_path)

        handler._send_json.assert_called_once()
        payload = handler._send_json.call_args[0][0]
        assert any(item["name"] == "api-skill" for item in payload["items"])

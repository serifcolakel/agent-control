from __future__ import annotations

import json
import os
import re
from .models import MemoryContext, Task


def _resolve_template_vars(text: str, agent_config: dict) -> str:
    """Replace {{KEY}} template variables with settings/secrets/env values.

    Priority: agent runtime.env > os.environ (which has settings+secrets
    injected by _load_control_plane_env in runner.py).
    """
    def _replace(m: re.Match) -> str:
        key = m.group(1)
        runtime = agent_config.get("runtime") if isinstance(agent_config, dict) else None
        env_dict = runtime.get("env", {}) if isinstance(runtime, dict) else {}
        value = env_dict.get(key) or os.environ.get(key)
        if value is not None:
            return str(value)
        return m.group(0)  # Leave {{KEY}} as-is if not found

    return re.sub(r"\{\{(\w+)\}\}", _replace, text)


class PromptManager:
    @staticmethod
    def _runtime(agent_config: dict) -> dict:
        runtime = agent_config.get("runtime")
        return runtime if isinstance(runtime, dict) else {}

    @classmethod
    def response_contract(cls, agent_config: dict) -> str:
        runtime = cls._runtime(agent_config)
        contract = runtime.get("response_contract")
        if isinstance(contract, str):
            return contract.strip()
        if isinstance(contract, (dict, list)):
            return json.dumps(contract, ensure_ascii=False, indent=2)
        return ""

    @classmethod
    def prompt_only_description(cls, agent_config: dict) -> str:
        runtime = cls._runtime(agent_config)
        description = runtime.get("prompt_only_description")
        if isinstance(description, str) and description.strip():
            return description.strip()
        return (
            "No external task was provided by tracker.\n"
            "Continue autonomous work according to the active prompt, "
            "project context, and recent memory."
        )

    @classmethod
    def validation_description(cls, agent_config: dict, provider_name: str) -> str:
        runtime = cls._runtime(agent_config)
        description = runtime.get("validation_description")
        if isinstance(description, str) and description.strip():
            return description.strip()
        return f"Validate provider execution path for {provider_name}."

    @classmethod
    def validation_prompt(cls, agent_config: dict) -> str:
        runtime = cls._runtime(agent_config)
        prompt = runtime.get("validation_prompt")
        if isinstance(prompt, str) and prompt.strip():
            return _resolve_template_vars(prompt.strip(), agent_config)
        return _resolve_template_vars(cls.response_contract(agent_config), agent_config)

    @staticmethod
    def build_prompt(task: Task, memory: MemoryContext, agent_config: dict) -> str:
        instruction = os.getenv("AGENT_PROMPT_OVERRIDE") or agent_config.get("instruction", "")

        task_block = (
            f"\n\n## Task\n"
            f"**{task.identifier}** — {task.title}\n"
            f"State: {task.state_name} | Priority: {task.priority}"
            + (f" | URL: {task.url}" if task.url else "")
            + f"\n\n{task.description or '(no description)'}"
        )

        history_block = ""
        if memory.recent_events:
            history_block = (
                "\n\n## Recent events\n"
                f"```json\n{json.dumps(memory.recent_events[:5], ensure_ascii=False)}\n```"
            )

        handoff_block = ""
        if memory.recent_handoffs:
            handoff_block = (
                "\n\n## Previous handoffs\n"
                f"```json\n{json.dumps(memory.recent_handoffs, ensure_ascii=False)}\n```"
            )

        skills = agent_config.get("skills", [])
        skills_block = ""
        if skills:
            skills_block = "\n\n## Skills\n" + "\n".join(f"- {s}" for s in skills)

        contract = PromptManager.response_contract(agent_config)
        contract_block = f"\n\n## Response Contract\n{contract}" if contract else ""

        prompt = f"{instruction}{task_block}{history_block}{handoff_block}{skills_block}{contract_block}".strip()
        return _resolve_template_vars(prompt, agent_config)


def get_strategy(agent_type: str | None = None):
    return PromptManager()

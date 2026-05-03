from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from typing import Any

from .models import MemoryContext, ProviderResult, Task
from .provider_base import ProviderAdapter


class OpenAIProviderAdapter(ProviderAdapter):
    def __init__(self, model: str, timeout_seconds: int = 90) -> None:
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.api_key = os.getenv("OPENAI_API_KEY", "")
        self.base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")

    def run(self, task: Task, memory: MemoryContext, prompt: str) -> ProviderResult:
        if not self.api_key:
            return ProviderResult(
                status="blocked",
                summary="OPENAI_API_KEY missing; provider cannot run.",
                blockers=["OPENAI_API_KEY is not configured"],
                next_action="Set OPENAI_API_KEY and rerun cycle.",
            )

        payload = {
            "model": self.model,
            "input": prompt,
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": "supervisor_result",
                    "schema": {
                        "type": "object",
                        "additionalProperties": False,
                        "properties": {
                            "status": {"type": "string", "enum": ["success", "blocked", "failed"]},
                            "summary": {"type": "string"},
                            "blockers": {"type": "array", "items": {"type": "string"}},
                            "next_action": {"type": "string"},
                        },
                        "required": ["status", "summary", "blockers", "next_action"],
                    },
                }
            },
        }

        try:
            raw = self._request(payload)
            parsed = self._parse_response(raw)
            return ProviderResult(
                status=parsed.get("status", "failed"),
                summary=parsed.get("summary", "Provider returned empty summary."),
                blockers=parsed.get("blockers", []),
                next_action=parsed.get("next_action", ""),
                raw_output=raw,
            )
        except Exception as exc:  # noqa: BLE001
            return ProviderResult(
                status="failed",
                summary=f"Provider call failed: {exc}",
                blockers=["Provider transport or parse error"],
                next_action="Inspect agent log and retry.",
            )

    def _request(self, payload: dict[str, Any]) -> str:
        request = urllib.request.Request(
            f"{self.base_url.rstrip('/')}/responses",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                return response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc

    def _parse_response(self, raw: str) -> dict[str, Any]:
        blob = json.loads(raw)

        if isinstance(blob.get("output_text"), str) and blob["output_text"].strip():
            return json.loads(blob["output_text"])

        for item in blob.get("output", []):
            for content in item.get("content", []):
                text = content.get("text")
                if isinstance(text, str) and text.strip():
                    return json.loads(text)

        for candidate in re.findall(r"\{.*\}", raw, flags=re.DOTALL):
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, dict) and "status" in parsed:
                    return parsed
            except json.JSONDecodeError:
                continue

        raise ValueError("Could not parse structured provider response")

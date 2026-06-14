from __future__ import annotations

import re
from abc import ABC, abstractmethod

from .models import MemoryContext, ProviderResult, Task


def _detect_quota_error(text: str) -> str | None:
    if not text:
        return None

    # Define regexes for common rate limit / quota / API key issues
    patterns = [
        (r"(rate\s*limit|quota\s*exceeded|usage\s*limit|limit\s*reached)", "Rate limit or quota exceeded"),
        (r"(insufficient\s*(funds|balance|credit)|credit\s*balance\s*too\s*low)", "Insufficient credit/funds"),
        (r"(unauthorized|invalid\s*api\s*key|api\s*key\s*invalid|authentication\s*failed|auth\s*failed)", "Invalid or unauthorized API key"),
        (r"(\b429\b|\b401\b)", "HTTP error 429 (Too Many Requests) or 401 (Unauthorized) detected")
    ]

    for pattern, desc in patterns:
        if re.search(pattern, text, re.IGNORECASE):
            return desc
    return None


class ProviderAdapter(ABC):
    @abstractmethod
    def run(self, task: Task, memory: MemoryContext, prompt: str) -> ProviderResult:
        raise NotImplementedError

    def preflight_check(self) -> ProviderResult:
        """Runs a minimal check to verify provider health before starting cycles."""
        return ProviderResult(status="completed", summary="Pre-flight check skipped or not applicable.")

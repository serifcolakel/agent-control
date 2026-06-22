"""Session manager: replaces LockFile with rich JSON state per agent."""
from __future__ import annotations

import json
import os
import time
import threading
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class SessionFile:
    sessionId: str
    agentId: str
    pid: int
    taskId: str
    taskTitle: str
    branch: str
    provider: str
    model: str
    startedAt: float
    updatedAt: float
    status: str          # idle | running | cooldown | error
    cycleCount: int = 0
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @staticmethod
    def from_dict(d: dict[str, Any]) -> "SessionFile":
        known = {f for f in SessionFile.__dataclass_fields__}
        extra = {k: v for k, v in d.items() if k not in known}
        filtered = {k: v for k, v in d.items() if k in known}
        filtered["extra"] = extra
        return SessionFile(**filtered)


_SESSIONS_DIR = Path(__file__).parent.parent / "data" / "sessions"


def _session_path(agent_id: str) -> Path:
    return _SESSIONS_DIR / f"{agent_id}.json"


class SessionManager:
    """Atomic per-agent session file.  Acts as lock + live state carrier."""

    def __init__(self, agent_id: str, sessions_dir: str | None = None) -> None:
        self.agent_id = agent_id
        self._dir = Path(sessions_dir) if sessions_dir else _SESSIONS_DIR
        self._path = self._dir / f"{agent_id}.json"
        self._fd: int | None = None
        self.session: SessionFile | None = None
        self._lock = threading.Lock()

    # ── Acquire (lock) ────────────────────────────────────────────────────────

    def acquire(
        self,
        *,
        task_id: str = "",
        task_title: str = "",
        branch: str = "",
        provider: str = "",
        model: str = "",
    ) -> bool:
        self._dir.mkdir(parents=True, exist_ok=True)
        try:
            self._fd = os.open(self._path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            return False

        now = time.time()
        self.session = SessionFile(
            sessionId=str(uuid.uuid4()),
            agentId=self.agent_id,
            pid=os.getpid(),
            taskId=task_id,
            taskTitle=task_title,
            branch=branch,
            provider=provider,
            model=model,
            startedAt=now,
            updatedAt=now,
            status="running",
        )
        self._write()
        return True

    # ── Update ────────────────────────────────────────────────────────────────

    def update(self, **kwargs: Any) -> None:
        if self.session is None:
            return
        for k, v in kwargs.items():
            if hasattr(self.session, k):
                setattr(self.session, k, v)
        self.session.updatedAt = time.time()
        self._write()

    def increment_cycle(self) -> None:
        if self.session:
            self.session.cycleCount += 1
            self.session.updatedAt = time.time()
            self._write()

    # ── Release (unlock) ──────────────────────────────────────────────────────

    def release(self) -> None:
        if self._fd is not None:
            try:
                os.close(self._fd)
            except OSError:
                pass
            self._fd = None
        try:
            self._path.unlink(missing_ok=True)
        except OSError:
            pass
        self.session = None

    # ── Read helpers (no lock required) ───────────────────────────────────────

    @staticmethod
    def read(agent_id: str, sessions_dir: str | None = None) -> SessionFile | None:
        path = (Path(sessions_dir) if sessions_dir else _SESSIONS_DIR) / f"{agent_id}.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return SessionFile.from_dict(data)
        except (FileNotFoundError, json.JSONDecodeError, TypeError):
            return None

    @staticmethod
    def list_all(sessions_dir: str | None = None) -> list[SessionFile]:
        d = Path(sessions_dir) if sessions_dir else _SESSIONS_DIR
        if not d.exists():
            return []
        sessions: list[SessionFile] = []
        for p in sorted(d.glob("*.json")):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                sessions.append(SessionFile.from_dict(data))
            except (json.JSONDecodeError, TypeError):
                continue
        return sessions

    # ── Internal ──────────────────────────────────────────────────────────────

    def _write(self) -> None:
        if self.session is None or self._fd is None:
            return
        with self._lock:
            payload = json.dumps(self.session.to_dict(), indent=2).encode("utf-8")
            os.lseek(self._fd, 0, os.SEEK_SET)
            os.ftruncate(self._fd, 0)
            os.write(self._fd, payload)

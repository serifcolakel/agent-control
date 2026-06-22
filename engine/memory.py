from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timedelta, timezone

from .models import MemoryContext, ProviderResult, Task


class MemoryStore:
    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA journal_mode=WAL")
        self._migrate()

    def _migrate(self) -> None:
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                agent_id TEXT NOT NULL DEFAULT 'unknown',
                task_id TEXT NOT NULL,
                task_identifier TEXT NOT NULL,
                provider TEXT NOT NULL,
                status TEXT NOT NULL,
                summary TEXT NOT NULL,
                error_text TEXT,
                started_at TEXT NOT NULL,
                finished_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS handoffs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cooldowns (
                task_id TEXT PRIMARY KEY,
                retry_after TEXT NOT NULL,
                reason TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS agent_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                agent_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                task_identifier TEXT,
                task_title TEXT,
                payload_json TEXT,
                created_at TEXT NOT NULL
            );
            """
        )
        self.conn.commit()
        self._add_column_if_missing("agent_events", "payload_json", "TEXT")

    def _add_column_if_missing(self, table: str, column: str, definition: str) -> None:
        with self._lock:
            cols = [row[1] for row in self.conn.execute(f"PRAGMA table_info({table})").fetchall()]
            if column not in cols:
                self.conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
                self.conn.commit()

    def close(self) -> None:
        with self._lock:
            self.conn.close()

    # ── Context ──────────────────────────────────────────────────────────────

    def build_context(self, task: Task) -> MemoryContext:
        with self._lock:
            events = self.conn.execute(
                """
                SELECT event_type, task_identifier, payload_json, created_at
                FROM agent_events WHERE task_identifier = ?
                ORDER BY id DESC LIMIT 20
                """,
                (task.identifier,),
            ).fetchall()

            handoffs = self.conn.execute(
                """
                SELECT payload_json, created_at
                FROM handoffs WHERE task_id = ?
                ORDER BY id DESC LIMIT 5
                """,
                (task.id,),
            ).fetchall()

        return MemoryContext(
            task_id=task.id,
            recent_events=[
                {
                    "type": row["event_type"],
                    "task": row["task_identifier"],
                    "payload": json.loads(row["payload_json"]) if row["payload_json"] else None,
                    "created_at": row["created_at"]
                }
                for row in events
            ],
            recent_handoffs=[
                {"created_at": row["created_at"], "payload": json.loads(row["payload_json"])}
                for row in handoffs
            ],
        )

    # ── Runs ─────────────────────────────────────────────────────────────────

    def save_run(
        self,
        task: Task,
        provider: str,
        started_at: datetime,
        finished_at: datetime,
        result: ProviderResult,
        error_text: str = "",
        agent_id: str = "unknown",
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO runs(agent_id, task_id, task_identifier, provider, status, summary, error_text, started_at, finished_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    agent_id,
                    task.id,
                    task.identifier,
                    provider,
                    result.status,
                    result.summary,
                    error_text,
                    started_at.isoformat(),
                    finished_at.isoformat(),
                ),
            )
            self.conn.execute(
                """
                DELETE FROM runs
                WHERE id NOT IN (
                    SELECT id FROM runs ORDER BY id DESC LIMIT 1000
                )
                """
            )
            self.conn.commit()

    def save_handoff(self, task: Task, result: ProviderResult) -> None:
        payload = {
            "status": result.status,
            "summary": result.summary,
            "raw_output": result.raw_output,
            "run_meta": result.run_meta or {},
            "payload": result.payload or {},
        }
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO handoffs(task_id, payload_json, created_at)
                VALUES (?, ?, ?)
                """,
                (task.id, json.dumps(payload, ensure_ascii=False), datetime.now(timezone.utc).isoformat()),
            )
            self.conn.commit()

    # ── Cooldowns ────────────────────────────────────────────────────────────

    def set_cooldown(self, task_id: str, minutes: int, reason: str) -> None:
        retry_after = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO cooldowns(task_id, retry_after, reason) VALUES (?, ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET retry_after=excluded.retry_after, reason=excluded.reason
                """,
                (task_id, retry_after.isoformat(), reason),
            )
            self.conn.commit()

    def clear_cooldown(self, task_id: str) -> None:
        with self._lock:
            self.conn.execute("DELETE FROM cooldowns WHERE task_id = ?", (task_id,))
            self.conn.commit()

    def is_in_cooldown(self, task_id: str) -> bool:
        with self._lock:
            row = self.conn.execute(
                "SELECT retry_after FROM cooldowns WHERE task_id = ?", (task_id,)
            ).fetchone()
        if not row:
            return False
        return datetime.fromisoformat(row["retry_after"]) > datetime.now(timezone.utc)

    # ── KV Store ─────────────────────────────────────────────────────────────

    def get_kv(self, key: str, default: str | None = None) -> str | None:
        with self._lock:
            row = self.conn.execute("SELECT value FROM kv_store WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default

    def set_kv(self, key: str, value: str) -> None:
        with self._lock:
            self.conn.execute(
                "INSERT INTO kv_store(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, value),
            )
            self.conn.commit()

    # ── Agent Events (dashboard state source) ────────────────────────────────

    def record_event(
        self,
        agent_id: str,
        event_type: str,
        task_identifier: str | None = None,
        task_title: str | None = None,
        payload: dict | None = None,
    ) -> None:
        """Record lifecycle events: cycle_start, task_start, task_done, task_failed, idle."""
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO agent_events(agent_id, event_type, task_identifier, task_title, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    agent_id,
                    event_type,
                    task_identifier,
                    task_title,
                    json.dumps(payload, ensure_ascii=False) if payload else None,
                    datetime.now(timezone.utc).isoformat()
                ),
            )
            self.conn.execute(
                """
                DELETE FROM agent_events
                WHERE agent_id = ? AND id NOT IN (
                    SELECT id FROM agent_events WHERE agent_id = ? ORDER BY id DESC LIMIT 2000
                )
                """,
                (agent_id, agent_id),
            )
            self.conn.commit()

    def get_agent_latest_event(self, agent_id: str) -> dict | None:
        with self._lock:
            row = self.conn.execute(
                """
                SELECT event_type, task_identifier, task_title, created_at
                FROM agent_events WHERE agent_id = ?
                ORDER BY id DESC LIMIT 1
                """,
                (agent_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_recent_runs(self, limit: int = 50) -> list[dict]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT agent_id, task_identifier, provider, status, summary, started_at, finished_at
                FROM runs ORDER BY id DESC LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(row) for row in rows]

    def get_metrics(self) -> dict:
        with self._lock:
            row = self.conn.execute(
                """
                SELECT
                    COUNT(*) as total,
                    SUM(CASE WHEN status IN ('success', 'completed') THEN 1 ELSE 0 END) as success_count,
                    SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) as failed_count,
                    AVG(
                        (julianday(finished_at) - julianday(started_at)) * 86400
                    ) as avg_duration_seconds
                FROM runs
                """
            ).fetchone()
        return dict(row) if row else {}

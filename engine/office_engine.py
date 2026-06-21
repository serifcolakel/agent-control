from __future__ import annotations

import logging
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class OfficeEngine:
    @staticmethod
    def parse_db_state(db_path: str | None, agent_id: str, is_active: bool, rooms: dict[str, str]) -> dict[str, Any]:
        state: dict[str, Any] = {"status": "Standby", "room": "Home", "task": "Awaiting next directive", "task_id": None, "history": [], "logs": []}
        if not db_path or not Path(db_path).exists():
            return state
        try:
            with sqlite3.connect(str(db_path)) as conn:
                conn.row_factory = sqlite3.Row
                ev = conn.execute(
                    """
                    SELECT event_type, task_identifier, task_title, created_at
                    FROM agent_events
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 1
                    """,
                    (agent_id,),
                ).fetchone()
                recent = conn.execute(
                    """
                    SELECT task_identifier, status, summary, finished_at
                    FROM runs
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 10
                    """,
                    (agent_id,),
                ).fetchall()
                events = conn.execute(
                    """
                    SELECT event_type, task_identifier, task_title, created_at
                    FROM agent_events
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 20
                    """,
                    (agent_id,),
                ).fetchall()
        except Exception as exc:
            logging.warning("OfficeEngine.parse_db_state db query failed for %s: %s", agent_id, exc)
            return state

        if recent:
            state["history"] = [
                r["task_identifier"]
                for r in recent
                if (r["status"] or "").strip().lower() in {"completed", "success"}
            ][:10]
            state["logs"] = [f'{r["task_identifier"]} {r["status"]}: {r["summary"]}' for r in recent][:20]
        if events:
            ev_logs = []
            for e in events:
                et = e["event_type"] or "event"
                tid = e["task_identifier"] or "-"
                title = e["task_title"] or ""
                ev_logs.append(f"[{et}] {tid} {title}".strip())
            state["logs"] = (ev_logs + state["logs"])[:40]

        if not ev:
            if not is_active:
                state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
            return state

        et = (ev["event_type"] or "").strip()
        tid = (ev["task_identifier"] or "").strip()
        ttitle = (ev["task_title"] or "").strip()
        task_text = ttitle or (f"Task {tid}" if tid else "Awaiting next directive")
        created_at = ev["created_at"] or ""
        last_age_sec = None
        try:
            last_age_sec = (datetime.now(timezone.utc) - datetime.fromisoformat(created_at)).total_seconds()
        except Exception as exc:
            logging.warning("OfficeEngine.parse_db_state date parsing error for %s: %s", agent_id, exc)

        if et in {"task_start"}:
            state.update({"status": "Working", "room": rooms.get("working", "Office"), "task_id": tid or None, "task": task_text})
        elif et in {"task_done"}:
            state.update({"status": "Idle", "room": rooms.get("idle", "Lobby"), "task_id": None, "task": "Awaiting next directive"})
        elif et in {"task_blocked"}:
            state.update({"status": "Blocked", "room": rooms.get("waiting", "Queue"), "task_id": tid or None, "task": task_text})
        elif et in {"task_failed"}:
            state.update({"status": "Error", "room": rooms.get("waiting", "Queue"), "task_id": tid or None, "task": task_text})
        elif et in {"idle", "cycle_start"}:
            state.update({"status": "Idle", "room": rooms.get("idle", "Lobby"), "task_id": None, "task": "Awaiting next directive"})
        else:
            state.update({"status": "Standby", "room": "Home", "task_id": tid or None, "task": task_text})

        if last_age_sec is not None and last_age_sec < 180 and state["status"] in {"Standby", "Idle"}:
            state["status"] = "Ready"
            state["room"] = rooms.get("idle", "Lobby")

        if not is_active and state["status"] not in {"Working", "Executing", "Ready"}:
            state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
        return state

    @staticmethod
    def parse_log(content: str | None, is_active: bool, rooms: dict[str, str]) -> dict[str, Any]:
        state: dict[str, Any] = {"status": "Standby", "room": "Home", "task": "Awaiting next directive", "task_id": None, "history": [], "logs": []}
        if not is_active:
            state.update({"status": "Offline", "room": "Lobby", "task": "Node inactive"})
            return state
        if not content:
            return state
        lines = content.splitlines()
        state["logs"] = [line.strip() for line in lines[-40:] if line.strip()]
        completed = re.findall(r"Task ([\w.-]+) completed with status=(?:completed|success)", content)
        completed += re.findall(r"Task ([\w.-]+)\s+→\s+status=(?:completed|success)", content)
        state["history"] = list(dict.fromkeys(completed).keys())[-10:]

        processing_match = None
        processing_idx = -1
        for pat in (
            r"\[[^\]]+\]\s+Processing\s+([\w.-]+)\s+\((.*?)\)",
            r"Processing task\s+([\w.-]+)\s+\((.*?)\)",
            r"Processing\s+([\w.-]+)\s+\((.*?)\)",
        ):
            m = list(re.finditer(pat, content))
            if m:
                processing_match = m[-1]
                processing_idx = m[-1].start()
                break

        cli_match = None
        cli_idx = -1
        m_cli = list(re.finditer(r"CLI provider command started for\s+([\w.-]+)", content))
        if m_cli:
            cli_match = m_cli[-1]
            cli_idx = m_cli[-1].start()

        done_idx = max(
            content.rfind("completed with status"),
            content.rfind("→ status="),
        )

        if processing_match and processing_idx > done_idx:
            tid = processing_match.group(1)
            tdesc = (processing_match.group(2) or tid).strip()
            state.update({
                "status": "Working",
                "room": rooms.get("working", "Office"),
                "task_id": tid,
                "task": tdesc,
            })
            if cli_match and cli_idx > processing_idx:
                state["status"] = "Executing"
                state["room"] = "Codex / Node"
            return state

        if cli_match and cli_idx > done_idx:
            tid = cli_match.group(1)
            state.update({
                "status": "Executing",
                "room": "Codex / Node",
                "task_id": tid,
                "task": f"Task {tid}",
            })
            return state

        return state

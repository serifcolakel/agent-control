from __future__ import annotations

import http.client
import json
import logging
import os
import sqlite3
from pathlib import Path


def _load_telegram_secrets() -> tuple[str | None, str | None]:
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = os.getenv("TELEGRAM_CHAT_ID")
    if token and chat_id:
        return token, chat_id

    db_candidates = [
        Path(__file__).resolve().parent / "data" / "agentctrl.db",
        Path(__file__).resolve().parents[1] / "engine" / "data" / "agentctrl.db",
    ]

    for db_path in db_candidates:
        if not db_path.exists():
            continue
        try:
            with sqlite3.connect(db_path) as conn:
                rows = conn.execute(
                    "SELECT key, value FROM secrets WHERE key IN (?, ?)",
                    ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),
                ).fetchall()
            secrets = {row[0]: row[1] for row in rows}
            token = token or secrets.get("TELEGRAM_BOT_TOKEN")
            chat_id = chat_id or secrets.get("TELEGRAM_CHAT_ID")
            if token and chat_id:
                break
        except Exception as exc:
            logging.warning("Telegram secrets load failed from %s: %s", db_path, exc)

    return token, chat_id


def send_telegram_message(text: str) -> None:
    token, chat_id = _load_telegram_secrets()

    if not token or not chat_id:
        logging.warning("Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set.")
        return

    payload = {"chat_id": chat_id, "text": text, "parse_mode": "Markdown"}

    try:
        conn = http.client.HTTPSConnection("api.telegram.org", timeout=10)
        conn.request("POST", f"/bot{token}/sendMessage", json.dumps(payload), {"Content-Type": "application/json"})
        response = conn.getresponse()
        
        if response.status == 400 and "parse_mode" in payload:
            response.read()
            conn.close()
            payload.pop("parse_mode")
            conn = http.client.HTTPSConnection("api.telegram.org", timeout=10)
            conn.request("POST", f"/bot{token}/sendMessage", json.dumps(payload), {"Content-Type": "application/json"})
            response = conn.getresponse()

        if response.status != 200:
            logging.error("Telegram API error: %s %s", response.status, response.read().decode())
        else:
            logging.info("Telegram notification sent.")
    except Exception as exc:
        logging.error("Failed to send Telegram message: %s", exc)

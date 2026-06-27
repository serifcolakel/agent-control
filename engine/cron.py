"""Minimal cron expression utilities — zero dependencies."""

from __future__ import annotations

import re
from datetime import datetime, timedelta


def validate(expr: str) -> str | None:
    """Validate a 5-field cron expression. Returns None if valid, error string if invalid."""
    raw = expr.strip()
    if not raw:
        return "Cron expression is empty"

    parts = raw.split()
    if len(parts) != 5:
        return f"Cron expression must have exactly 5 fields, got {len(parts)}: {raw}"

    names = ["minute", "hour", "day-of-month", "month", "day-of-week"]
    limits = [(0, 59), (0, 23), (1, 31), (1, 12), (0, 7)]
    for i, (part, (lo, hi)) in enumerate(zip(parts, limits)):
        err = _validate_field(part, lo, hi)
        if err:
            return f"Invalid {names[i]} field '{part}': {err}"
    return None


def _validate_field(raw: str, lo: int, hi: int) -> str | None:
    if raw == "*":
        return None
    if re.match(r"^\*/\d+$", raw):
        step = int(raw[2:])
        if step < 1:
            return "step must be >= 1"
        return None
    if re.match(r"^[\d,\-]+$", raw):
        for token in raw.split(","):
            if "-" in token:
                a, b = token.split("-", 1)
                if not a.isdigit() or not b.isdigit():
                    return f"invalid range '{token}'"
                if not (lo <= int(a) <= hi and lo <= int(b) <= hi):
                    return f"value {token} out of range [{lo}, {hi}]"
            else:
                if not token.isdigit():
                    return f"invalid value '{token}'"
                v = int(token)
                if not (lo <= v <= hi):
                    return f"value {v} out of range [{lo}, {hi}]"
        return None
    return "unexpected characters"


def next_run(expr: str, after: datetime | None = None) -> datetime | None:
    """Return the next datetime matching the cron expression after *after* (default: now).

    Returns None if no match is found within 2 years — this signals a broken
    expression, not a valid never-fire cron.
    """
    parts = expr.strip().split()
    if len(parts) != 5:
        return None

    minute_pat, hour_pat, dom_pat, month_pat, dow_pat = parts
    dt = (after or datetime.now()).replace(second=0, microsecond=0) + timedelta(minutes=1)

    # Safety limit: scan up to 2 years
    for _ in range(1_051_200):
        if (_field_match(minute_pat, dt.minute, 0, 59)
                and _field_match(hour_pat, dt.hour, 0, 23)
                and _field_match(dom_pat, dt.day, 1, 31)
                and _field_match(month_pat, dt.month, 1, 12)
                and _cron_dow_match(dow_pat, dt.weekday())):
            return dt
        dt += timedelta(minutes=1)
    return None


def _field_match(pattern: str, value: int, lo: int, hi: int) -> bool:
    if pattern == "*":
        return True
    if pattern.startswith("*/"):
        step = int(pattern[2:])
        return (value % step) == 0
    if "," in pattern:
        return value in (_parse_int(v) for v in pattern.split(","))
    if "-" in pattern:
        a, b = pattern.split("-", 1)
        return int(a) <= value <= int(b)
    return int(pattern) == value


def _cron_dow_match(pattern: str, py_dow: int) -> bool:
    """Match day-of-week. Python weekday(): 0=Mon → 6=Sun.
    Cron: 0=Sun, 1=Mon, …, 6=Sat, 7=Sun.
    We convert py_dow to cron DOW, then match.
    """
    # py_dow 0(Mon) → cron 1, py_dow 6(Sun) → cron 0
    cron_dow = (py_dow + 1) % 7
    # Expand 7 → 0 (both mean Sunday in cron)
    expanded = pattern
    if "7" in expanded:
        expanded = expanded.replace("7", "0")
    return _field_match(expanded, cron_dow, 0, 6)


def _parse_int(raw: str) -> int:
    return int(raw.strip())

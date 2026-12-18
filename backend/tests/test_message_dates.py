from datetime import datetime, timezone

from backend.resources import _normalize_message_date


def test_normalizes_telegram_html_gmt_offset():
    assert _normalize_message_date("24.08.2025 23:27:25 GMT+01:00") == "2025-08-24T23:27:25+01:00"


def test_normalizes_iso_timestamp():
    assert _normalize_message_date("2025-08-24T22:27:25Z") == "2025-08-24T22:27:25+00:00"


def test_normalizes_unix_timestamp():
    expected = datetime.fromtimestamp(1756070845, tz=timezone.utc).isoformat()
    assert _normalize_message_date("1756070845") == expected


def test_unknown_date_does_not_break_indexing():
    assert _normalize_message_date("date illisible") is None

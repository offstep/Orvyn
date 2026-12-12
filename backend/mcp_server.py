from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

mcp = FastMCP(
    "ORVYN",
    streamable_http_path="/",
    json_response=True,
    stateless_http=True,
    transport_security=TransportSecuritySettings(
        allowed_hosts=[
            "orvyn-telegram-api-production.up.railway.app",
            "orvyn-telegram-api-production.up.railway.app:*",
        ]
    ),
)
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data/sessions"))


def _owner_id() -> str:
    """Fail closed: this MCP credential is scoped to one configured ORVYN account."""
    owner = os.environ.get("ORVYN_MCP_OWNER_ID", "").strip()
    if not owner:
        raise RuntimeError(
            "ORVYN_MCP_OWNER_ID is not configured; refusing to expose the shared index."
        )
    return owner


def _read_connection() -> sqlite3.Connection | None:
    try:
        from .resources import _global_db
    except ImportError:
        from resources import _global_db
    initialized = _global_db(DATA_DIR)
    initialized.close()
    database = DATA_DIR / "global-index.sqlite3"
    if not database.is_file():
        return None
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.create_function("orvyn_datetime", 1, _sortable_datetime, deterministic=True)
    connection.execute("PRAGMA query_only = ON")
    return connection


def _sortable_datetime(value: Any) -> str:
    """Normalize Telegram date strings to a lexically sortable UTC timestamp."""
    raw = str(value or "").strip()
    if not raw:
        return "1:"
    parsed: datetime | None = None
    iso_value = raw[:-1] + "+00:00" if raw.endswith(("Z", "z")) else raw
    try:
        parsed = datetime.fromisoformat(iso_value)
    except ValueError:
        for fmt in (
            "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M",
            "%d/%m/%Y", "%d-%m-%Y %H:%M:%S", "%d-%m-%Y %H:%M",
            "%d-%m-%Y", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d %H:%M",
            "%Y/%m/%d",
        ):
            try:
                parsed = datetime.strptime(raw, fmt)
                break
            except ValueError:
                continue
    if parsed is None:
        # Keep unrecognized values deterministic, but after valid parsed dates.
        return "1:" + raw
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return "0:" + parsed.strftime("%Y-%m-%dT%H:%M:%S.%f")


def _empty() -> dict[str, Any]:
    return {"total": 0, "messages": []}


def _message_dict(row: sqlite3.Row, compact: bool = False) -> dict[str, Any]:
    item = dict(row)
    item["ref"] = {
        "resource_id": item.pop("resource_id"),
        "message_id": item.pop("message_id"),
    }
    item.pop("owner_id", None)
    if compact:
        return {
            "ref": item["ref"],
            "date": item.get("date"),
            "author": item.get("author"),
            "author_id": item.get("author_id"),
            "chat": item.get("chat"),
            "text": item.get("text"),
            "reply_to": item.get("reply_to"),
        }
    return item


def _filters(
    query: str = "",
    author: str = "",
    chat: str = "",
    date_from: str = "",
    date_to: str = "",
    time_from: str = "",
    time_to: str = "",
) -> tuple[list[str], list[Any]]:
    clauses = ["owner_id = ?"]
    params: list[Any] = [_owner_id()]
    if query.strip():
        clauses.append("instr(lower(text), lower(?)) > 0")
        params.append(query.strip())
    if author.strip():
        clauses.append("(author LIKE ? OR author_id = ?)")
        params.extend([f"%{author.strip()}%", author.strip()])
    if chat.strip():
        clauses.append("chat LIKE ?")
        params.append(f"%{chat.strip()}%")
    if date_from.strip():
        clauses.append("substr(date, 1, 10) >= ?")
        params.append(date_from.strip()[:10])
    if date_to.strip():
        clauses.append("substr(date, 1, 10) <= ?")
        params.append(date_to.strip()[:10])
    if time_from.strip():
        clauses.append("substr(date, 12, 5) >= ?")
        params.append(time_from.strip()[:5])
    if time_to.strip():
        clauses.append("substr(date, 12, 5) <= ?")
        params.append(time_to.strip()[:5])
    if not query.strip() and not any(
        value.strip() for value in (author, chat, date_from, date_to, time_from, time_to)
    ):
        raise ValueError(
            "Pour une recherche sans mot-clé, indique au moins un auteur, un groupe ou une période."
        )
    return clauses, params


@mcp.tool()
def search_messages(
    query: str = "",
    author: str = "",
    chat: str = "",
    date_from: str = "",
    date_to: str = "",
    time_from: str = "",
    time_to: str = "",
    sort: str = "desc",
    limit: int = 20,
    offset: int = 0,
    compact: bool = False,
) -> dict[str, Any]:
    """Search authorized Telegram archives. Supports author/chat/date/time filters, empty query with filters, pagination and compact output. Dates use YYYY-MM-DD; times use HH:MM."""
    try:
        clauses, params = _filters(query, author, chat, date_from, date_to, time_from, time_to)
    except ValueError as exc:
        return {"error": str(exc), **_empty()}
    limit = max(1, min(int(limit), 100))
    offset = max(0, int(offset))
    direction = "ASC" if sort.lower() in {"asc", "oldest", "chronological"} else "DESC"
    connection = _read_connection()
    if connection is None:
        return {"scope": "authorized_archives", **_empty()}
    try:
        where = " AND ".join(clauses)
        total = connection.execute(
            "SELECT COUNT(*) FROM global_messages WHERE " + where, params
        ).fetchone()[0]
        rows = connection.execute(
            """SELECT owner_id, resource_id, message_id, author_id, author,
                      date, substr(text, 1, 4000) AS text, chat, reply_to
               FROM global_messages WHERE """ + where +
            f" ORDER BY date {direction}, id {direction} LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        return {
            "scope": "authorized_archives",
            "query": query,
            "total": total,
            "limit": limit,
            "offset": offset,
            "sort": direction.lower(),
            "compact": compact,
            "messages": [_message_dict(row, compact) for row in rows],
        }
    finally:
        connection.close()


@mcp.tool()
def list_archives(limit: int = 100) -> dict[str, Any]:
    """List only archives belonging to the account authorized for this MCP connection."""
    limit = max(1, min(int(limit), 200))
    connection = _read_connection()
    if connection is None:
        return {"total": 0, "archives": []}
    try:
        owner = _owner_id()
        total = connection.execute(
            "SELECT COUNT(*) FROM global_resources WHERE status = 'ready' AND owner_id = ?",
            (owner,),
        ).fetchone()[0]
        rows = connection.execute(
            """SELECT resource_id, filename, size_bytes, message_count, imported_at, status
               FROM global_resources WHERE status = 'ready' AND owner_id = ?
               ORDER BY imported_at DESC LIMIT ?""",
            (owner, limit),
        ).fetchall()
        return {"total": total, "archives": [dict(row) for row in rows]}
    finally:
        connection.close()


@mcp.tool()
def get_message(resource_id: str, message_id: str, compact: bool = False) -> dict[str, Any]:
    """Retrieve one exact message from an archive accessible to this MCP connection."""
    connection = _read_connection()
    if connection is None:
        return {"found": False, "messages": []}
    try:
        rows = connection.execute(
            """SELECT owner_id, resource_id, message_id, author_id, author,
                      date, text, chat, reply_to
               FROM global_messages
               WHERE owner_id = ? AND resource_id = ? AND message_id = ?
               LIMIT 10""",
            (_owner_id(), resource_id, message_id),
        ).fetchall()
        return {"found": bool(rows), "messages": [_message_dict(row, compact) for row in rows]}
    finally:
        connection.close()


@mcp.tool()
def get_context(
    resource_id: str,
    message_id: str,
    before: int = 100,
    after: int = 100,
    compact: bool = False,
) -> dict[str, Any]:
    """Return chronological context around a reference message, up to 100 before and 100 after, from the same archive without gaps."""
    before = max(0, min(int(before), 100))
    after = max(0, min(int(after), 100))
    connection = _read_connection()
    if connection is None:
        return {"found": False, **_empty()}
    try:
        owner = _owner_id()
        anchor = connection.execute(
            """SELECT id, date FROM global_messages
               WHERE owner_id = ? AND resource_id = ? AND message_id = ?
               ORDER BY id LIMIT 1""",
            (owner, resource_id, message_id),
        ).fetchone()
        if not anchor:
            return {"found": False, **_empty()}
        # Rank and fetch with the same parsed chronological key. Raw Telegram
        # dates may be ISO strings or DD/MM/YYYY and must never be compared as text.
        rank = connection.execute(
            """SELECT COUNT(*) FROM global_messages
               WHERE owner_id = ? AND resource_id = ?
                 AND (orvyn_datetime(date) < orvyn_datetime(?)
                      OR (orvyn_datetime(date) = orvyn_datetime(?) AND id <= ?))""",
            (owner, resource_id, anchor["date"], anchor["date"], anchor["id"]),
        ).fetchone()[0]
        total = connection.execute(
            "SELECT COUNT(*) FROM global_messages WHERE owner_id = ? AND resource_id = ?",
            (owner, resource_id),
        ).fetchone()[0]
        offset = max(0, rank - 1 - before)
        start = max(0, rank - before)
        wanted = min(total - offset, before + 1 + after)
        rows = connection.execute(
            """SELECT owner_id, resource_id, message_id, author_id, author,
                      date, text, chat, reply_to
               FROM global_messages WHERE owner_id = ? AND resource_id = ?
               ORDER BY orvyn_datetime(date) ASC, id ASC LIMIT ? OFFSET ?""",
            (owner, resource_id, wanted, offset),
        ).fetchall()
        messages = [_message_dict(row, compact) for row in rows]
        return {
            "found": True,
            "anchor_message_id": message_id,
            "before": min(before, rank - 1),
            "after": min(after, total - rank),
            "total_in_archive": total,
            "messages": messages,
        }
    finally:
        connection.close()


@mcp.tool()
def search_by_author(
    author: str,
    chat: str = "",
    date_from: str = "",
    date_to: str = "",
    limit: int = 50,
    offset: int = 0,
    compact: bool = True,
) -> dict[str, Any]:
    """Find messages by display name or stable Telegram author_id."""
    return search_messages(
        query="", author=author, chat=chat, date_from=date_from, date_to=date_to,
        limit=limit, offset=offset, sort="asc", compact=compact,
    )


@mcp.tool()
def get_replies(
    resource_id: str,
    message_id: str,
    limit: int = 100,
    compact: bool = False,
) -> dict[str, Any]:
    """Find messages that directly reply to the specified message in the same archive."""
    connection = _read_connection()
    if connection is None:
        return _empty()
    try:
        owner = _owner_id()
        exists = connection.execute(
            """SELECT 1 FROM global_messages
               WHERE owner_id = ? AND resource_id = ? AND message_id = ? LIMIT 1""",
            (owner, resource_id, message_id),
        ).fetchone()
        if not exists:
            return {"found": False, **_empty()}
        rows = connection.execute(
            """SELECT owner_id, resource_id, message_id, author_id, author,
                      date, text, chat, reply_to
               FROM global_messages
               WHERE owner_id = ? AND resource_id = ? AND reply_to = ?
               ORDER BY date ASC, id ASC LIMIT ?""",
            (owner, resource_id, message_id, max(1, min(int(limit), 200))),
        ).fetchall()
        return {"found": True, "total": len(rows), "messages": [_message_dict(row, compact) for row in rows]}
    finally:
        connection.close()

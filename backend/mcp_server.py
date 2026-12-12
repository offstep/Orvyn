from __future__ import annotations

import os
import sqlite3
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


def _read_connection() -> sqlite3.Connection | None:
    # Migrate existing per-user indexes before an MCP client reads the shared index.
    try:
        from .resources import _global_db
    except ImportError:  # Running as uvicorn main:app from the backend directory.
        from resources import _global_db
    initialized = _global_db(DATA_DIR)
    initialized.close()

    database = DATA_DIR / "global-index.sqlite3"
    if not database.is_file():
        return None
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only = ON")
    return connection


@mcp.tool()
def search_messages(
    query: str,
    author: str = "",
    chat: str = "",
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    """Search the shared ORVYN index across every imported Telegram archive.

    Returns matching messages with their archive and owner provenance.
    This tool is read-only. Use a short distinctive phrase where possible.
    """
    query = query.strip()
    if not query or len(query) > 200:
        return {"error": "query must contain 1 to 200 characters", "messages": []}
    limit = max(1, min(int(limit), 50))
    offset = max(0, int(offset))
    connection = _read_connection()
    if connection is None:
        return {"scope": "shared_all_archives", "total": 0, "messages": []}
    try:
        clauses = ["instr(lower(text), lower(?)) > 0"]
        params: list[Any] = [query]
        if author.strip():
            clauses.append("(author LIKE ? OR author_id = ?)")
            params.extend([f"%{author.strip()}%", author.strip()])
        if chat.strip():
            clauses.append("chat LIKE ?")
            params.append(f"%{chat.strip()}%")
        where = " AND ".join(clauses)
        total = connection.execute(
            "SELECT COUNT(*) FROM global_messages WHERE " + where, params
        ).fetchone()[0]
        rows = connection.execute(
            """SELECT owner_id, resource_id, message_id, author_id, author,
                      date, substr(text, 1, 4000) AS text, chat, reply_to
               FROM global_messages WHERE """ + where +
            " ORDER BY date DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        return {
            "scope": "shared_all_archives",
            "query": query,
            "total": total,
            "limit": limit,
            "offset": offset,
            "messages": [dict(row) for row in rows],
        }
    finally:
        connection.close()


@mcp.tool()
def list_archives(limit: int = 100) -> dict[str, Any]:
    """List archives available in the shared ORVYN index, with message counts."""
    limit = max(1, min(int(limit), 200))
    connection = _read_connection()
    if connection is None:
        return {"total": 0, "archives": []}
    try:
        total = connection.execute(
            "SELECT COUNT(*) FROM global_resources WHERE status = 'ready'"
        ).fetchone()[0]
        rows = connection.execute(
            """SELECT owner_id, resource_id, filename, size_bytes, message_count,
                      imported_at, status
               FROM global_resources WHERE status = 'ready'
               ORDER BY imported_at DESC LIMIT ?""",
            (limit,),
        ).fetchall()
        return {"total": total, "archives": [dict(row) for row in rows]}
    finally:
        connection.close()


@mcp.tool()
def get_message(owner_id: str, resource_id: str, message_id: str) -> dict[str, Any]:
    """Retrieve an exact Telegram message using its archive provenance identifiers."""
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
            (owner_id, resource_id, message_id),
        ).fetchall()
        return {"found": bool(rows), "messages": [dict(row) for row in rows]}
    finally:
        connection.close()

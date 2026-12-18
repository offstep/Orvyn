from __future__ import annotations

import asyncio
import fcntl
import json
import logging
import html as html_lib
import io
import zipfile
import tempfile
from html.parser import HTMLParser
import os
import shutil
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, Field

try:
    from . import hybrid_storage as hybrid
except ImportError:
    import hybrid_storage as hybrid

router = APIRouter(prefix="/resources", tags=["resources"])
_RECOVERY_CALLBACK = None
_WORKER_CALLBACK = None
_RECOVERY_TASKS: set[asyncio.Task] = set()


async def run_worker_forever() -> None:
    """Dedicated worker entry point; API and worker share the Railway data volume."""
    if _WORKER_CALLBACK is None:
        raise RuntimeError("Resource worker callback was not initialized by the application.")
    logging.info("ORVYN archive worker started")
    while True:
        try:
            processed = await _WORKER_CALLBACK()
            if not processed:
                await asyncio.sleep(2)
        except asyncio.CancelledError:
            raise
        except Exception:
            logging.exception("ORVYN archive worker loop failed")
            await asyncio.sleep(5)


async def recover_pending_resources() -> None:
    if _RECOVERY_CALLBACK is not None:
        await _RECOVERY_CALLBACK()
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
MAX_EXTRACTED_BYTES = 500 * 1024 * 1024
CHUNK_SIZE = 1024 * 1024
UPLOAD_PART_BYTES = 8 * 1024 * 1024


def _paths(data_dir: Path, user_id: str, resource_id: str) -> tuple[Path, Path]:
    try:
        uid = str(uuid.UUID(user_id))
        rid = str(uuid.UUID(resource_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="Identifiant de ressource invalide.") from None
    root = data_dir / "resources" / uid / rid
    return root, root / "original"


def _legacy_db_readonly(data_dir: Path, user_id: str) -> sqlite3.Connection:
    """Read an existing Railway index without creating WAL files or changing its schema."""
    uid = str(uuid.UUID(user_id))
    path = data_dir / "resources" / uid / "index.sqlite3"
    if not path.is_file():
        raise FileNotFoundError(path)
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only=ON")
    return conn


def _db(data_dir: Path, user_id: str) -> sqlite3.Connection:
    try:
        uid = str(uuid.UUID(user_id))
    except ValueError:
        raise HTTPException(status_code=401, detail="Identifiant utilisateur invalide.") from None
    root = data_dir / "resources" / uid
    root.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(root / "index.sqlite3", timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA temp_store=MEMORY")
    conn.execute("PRAGMA cache_size=-32000")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("""CREATE TABLE IF NOT EXISTS resources (
        id TEXT PRIMARY KEY, filename TEXT NOT NULL, size_bytes INTEGER NOT NULL,
        message_count INTEGER NOT NULL DEFAULT 0, imported_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ready', error TEXT,
        processed_count INTEGER NOT NULL DEFAULT 0, progress_phase TEXT
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS messages (
        resource_id TEXT NOT NULL, message_id TEXT, author_id TEXT, author TEXT,
        date TEXT, text TEXT NOT NULL, chat TEXT, reply_to TEXT,
        FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
    )""")
    columns = {row[1] for row in conn.execute('PRAGMA table_info(resources)').fetchall()}
    if 'error' not in columns:
        conn.execute('ALTER TABLE resources ADD COLUMN error TEXT')
    if 'processed_count' not in columns:
        conn.execute('ALTER TABLE resources ADD COLUMN processed_count INTEGER NOT NULL DEFAULT 0')
    if 'progress_phase' not in columns:
        conn.execute('ALTER TABLE resources ADD COLUMN progress_phase TEXT')
    conn.execute("CREATE INDEX IF NOT EXISTS messages_resource_date ON messages(resource_id, date)")
    conn.execute("CREATE INDEX IF NOT EXISTS messages_resource_author ON messages(resource_id, author_id)")
    conn.commit()
    return conn



def _global_db(data_dir: Path) -> sqlite3.Connection:
    """Open ORVYN's shared, provenance-preserving index and import legacy user indexes."""
    data_dir.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(data_dir / "global-index.sqlite3", timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA temp_store=MEMORY")
    conn.execute("PRAGMA cache_size=-64000")
    conn.execute("""CREATE TABLE IF NOT EXISTS global_resources (
        resource_id TEXT NOT NULL, owner_id TEXT NOT NULL, filename TEXT NOT NULL,
        size_bytes INTEGER NOT NULL, message_count INTEGER NOT NULL DEFAULT 0,
        imported_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ready', error TEXT,
        PRIMARY KEY(owner_id, resource_id)
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS global_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id TEXT NOT NULL,
        resource_id TEXT NOT NULL, message_id TEXT, author_id TEXT, author TEXT,
        date TEXT, text TEXT NOT NULL, chat TEXT, reply_to TEXT
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS global_legacy_imports (
        source_path TEXT PRIMARY KEY, imported_at TEXT NOT NULL
    )""")
    conn.execute("CREATE INDEX IF NOT EXISTS global_messages_date ON global_messages(date)")
    conn.execute("CREATE INDEX IF NOT EXISTS global_messages_author ON global_messages(author_id, author)")
    conn.execute("CREATE INDEX IF NOT EXISTS global_messages_resource ON global_messages(owner_id, resource_id)")
    conn.commit()

    # One-time migration per legacy SQLite file. INSERT OR IGNORE makes retries safe.
    legacy_root = data_dir / "resources"
    if legacy_root.exists():
        for user_root in legacy_root.iterdir():
            legacy_path = user_root / "index.sqlite3"
            if not user_root.is_dir() or not legacy_path.is_file():
                continue
            source_path = str(legacy_path.resolve())
            if conn.execute("SELECT 1 FROM global_legacy_imports WHERE source_path=?", (source_path,)).fetchone():
                continue
            try:
                old = sqlite3.connect(f"file:{source_path}?mode=ro", uri=True, timeout=10)
                old.row_factory = sqlite3.Row
                resources = old.execute("SELECT * FROM resources").fetchall()
                for resource in resources:
                    owner_id = str(user_root.name)
                    inserted = conn.execute(
                        """INSERT OR IGNORE INTO global_resources
                        (resource_id,owner_id,filename,size_bytes,message_count,imported_at,status,error)
                        VALUES(?,?,?,?,?,?,?,?)""",
                        (resource["id"], owner_id, resource["filename"], resource["size_bytes"],
                         resource["message_count"], resource["imported_at"], resource["status"],
                         resource["error"] if "error" in resource.keys() else None),
                    ).rowcount
                    if inserted:
                        cursor = old.execute(
                            """SELECT resource_id,message_id,author_id,author,date,text,chat,reply_to
                            FROM messages WHERE resource_id=?""", (resource["id"],)
                        )
                        insert_sql = """INSERT INTO global_messages
                            (owner_id,resource_id,message_id,author_id,author,date,text,chat,reply_to)
                            VALUES(?,?,?,?,?,?,?,?,?)"""
                        while True:
                            rows = cursor.fetchmany(500)
                            if not rows:
                                break
                            conn.executemany(
                                insert_sql,
                                [(owner_id, *tuple(row)) for row in rows],
                            )
                            conn.commit()
                old.close()
                conn.execute(
                    "INSERT OR REPLACE INTO global_legacy_imports(source_path,imported_at) VALUES(?,?)",
                    (source_path, datetime.now(timezone.utc).isoformat()),
                )
                conn.commit()
            except Exception:
                logging.exception("Legacy ORVYN index migration failed: %s", source_path)
    return conn


def _sync_global_resource(data_dir: Path, user_id: str, resource_id: str) -> None:
    """Publish one completed archive into the shared index without losing its owner/source."""
    local = _db(data_dir, user_id)
    shared = _global_db(data_dir)
    try:
        resource = local.execute("SELECT * FROM resources WHERE id=?", (resource_id,)).fetchone()
        if not resource:
            return
        shared.execute(
            """INSERT OR REPLACE INTO global_resources
            (resource_id,owner_id,filename,size_bytes,message_count,imported_at,status,error)
            VALUES(?,?,?,?,?,?,?,?)""",
            (resource_id, str(uuid.UUID(user_id)), resource["filename"], resource["size_bytes"],
             resource["message_count"], resource["imported_at"], resource["status"], resource["error"]),
        )
        shared.execute(
            "DELETE FROM global_messages WHERE owner_id=? AND resource_id=?",
            (str(uuid.UUID(user_id)), resource_id),
        )
        cursor = local.execute(
            """SELECT message_id,author_id,author,date,text,chat,reply_to
            FROM messages WHERE resource_id=?""", (resource_id,)
        )
        owner = str(uuid.UUID(user_id))
        insert_sql = """INSERT INTO global_messages
            (owner_id,resource_id,message_id,author_id,author,date,text,chat,reply_to)
            VALUES(?,?,?,?,?,?,?,?,?)"""
        while True:
            rows = cursor.fetchmany(500)
            if not rows:
                break
            shared.executemany(
                insert_sql,
                [(owner, resource_id, *tuple(row)) for row in rows],
            )
            shared.commit()
    finally:
        local.close()
        shared.close()



def _plain_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(str(part.get("text", "")) if isinstance(part, dict) else str(part) for part in value)
    return "" if value is None else str(value)


def _normalize_message_date(value: Any) -> str | None:
    """Convert Telegram export dates to PostgreSQL-safe ISO-8601 timestamps.

    Telegram Desktop HTML exports may expose values such as
    '24.08.2025 23:27:25 GMT+01:00', which PostgREST/PostgreSQL cannot
    reliably cast using the database's DateStyle setting.
    """
    if value is None:
        return None
    raw = str(value).strip()
    if not raw:
        return None

    # Telegram JSON may provide a Unix timestamp in date_unixtime.
    try:
        if raw.isdigit():
            return datetime.fromtimestamp(float(raw), tz=timezone.utc).isoformat()
    except (OverflowError, OSError, ValueError):
        return None

    # ISO-8601 values, including the trailing Z form.
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.isoformat()
    except ValueError:
        pass

    # Telegram Desktop HTML title format and common locale variants.
    for date_format in (
        "%d.%m.%Y %H:%M:%S GMT%z",
        "%d.%m.%Y %H:%M:%S %z",
        "%d.%m.%Y %H:%M:%S",
        "%d.%m.%Y %H:%M",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
    ):
        try:
            parsed = datetime.strptime(raw, date_format)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            return parsed.isoformat()
        except ValueError:
            continue

    # Keep the message importable even when an export contains an unknown
    # date representation; an absent date is safer than aborting the batch.
    logging.warning("Unsupported Telegram message date skipped: %r", raw[:120])
    return None


def _message_rows(payload: Any, resource_id: str):
    if isinstance(payload, dict):
        chat_title = payload.get("name") or payload.get("title") or payload.get("chat", {}).get("name") if isinstance(payload.get("chat"), dict) else payload.get("name") or payload.get("title")
        messages = payload.get("messages", [])
    elif isinstance(payload, list):
        chat_title, messages = None, payload
    else:
        raise ValueError("Format JSON Telegram non reconnu : tableau 'messages' absent.")
    if not isinstance(messages, list):
        raise ValueError("Le champ 'messages' doit être une liste.")
    for item in messages:
        if not isinstance(item, dict):
            continue
        author_id = item.get("from_id") or item.get("sender_id") or item.get("user_id")
        yield (
            resource_id,
            str(item.get("id") or "") or None,
            str(author_id) if author_id is not None else None,
            str(item.get("from") or item.get("sender") or item.get("author") or "") or None,
            str(item.get("date") or item.get("date_unixtime") or "") or None,
            _plain_text(item.get("text") or item.get("message")),
            str(item.get("chat") or chat_title or "") or None,
            str(item.get("reply_to_message_id") or item.get("reply_to") or "") or None,
        )


async def _save_upload(upload: UploadFile, destination: Path) -> int:
    size = 0
    with destination.open("wb") as target:
        while True:
            chunk = await upload.read(CHUNK_SIZE)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                target.close()
                destination.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Fichier trop volumineux (limite : 250 Mo).")
            target.write(chunk)
    return size


def _load_json_file(path: Path) -> Any:
    with path.open("r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def _json_message_rows(path: Path, resource_id: str):
    """Stream Telegram JSON one message at a time instead of loading huge exports into RAM."""
    import ijson

    prefix = None
    chat_title = path.stem
    with path.open("rb") as handle:
        for item_prefix, event, value in ijson.parse(handle):
            if item_prefix in {"name", "title", "chat.name"} and event in {"string", "number"}:
                chat_title = str(value)
            if item_prefix == "" and event == "start_array":
                prefix = "item"
                break
            if item_prefix == "messages" and event == "start_array":
                prefix = "messages.item"
                break
    if prefix is None:
        raise ValueError("Format JSON Telegram non reconnu : tableau 'messages' absent.")
    with path.open("rb") as handle:
        for item in ijson.items(handle, prefix):
            if isinstance(item, dict):
                yield from _message_rows({"name": chat_title, "messages": [item]}, resource_id)



class UploadInit(BaseModel):
    filename: str = Field(min_length=1, max_length=180)
    size_bytes: int = Field(gt=0, le=MAX_UPLOAD_BYTES)
    last_modified: int = Field(ge=0, default=0)



class _TelegramHTMLParser(HTMLParser):
    """Extract Telegram Desktop HTML messages without external parser dependencies."""
    def __init__(self, chat_name: str):
        super().__init__(convert_charrefs=True)
        self.chat_name = chat_name
        self.depth = 0
        self.message_depth = None
        self.message = None
        self.capture = None
        self.rows = []
        self.last_author = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = set((attrs.get("class") or "").split())
        if tag == "div" and self.message is None and "message" in classes and ({"default", "joined"} & classes):
            self.depth = 1
            self.message_depth = 1
            raw_id = attrs.get("id") or ""
            self.message = {"id": raw_id.replace("message", "", 1) if raw_id.startswith("message") else raw_id,
                            "author": "", "date": None, "text": ""}
            return
        if self.message is None:
            return
        if tag == "br" and self.capture and self.capture[0] == "text":
            self.message["text"] += "\n"
        if tag == "div":
            self.depth += 1
            if "from_name" in classes:
                self.capture = ("author", self.depth)
            elif "date" in classes and "details" in classes:
                self.message["date"] = attrs.get("title") or self.message["date"]
            elif "text" in classes:
                self.capture = ("text", self.depth)

    def handle_endtag(self, tag):
        if self.message is None or tag != "div":
            return
        if self.capture and self.depth == self.capture[1]:
            self.capture = None
        if self.depth == self.message_depth:
            author = (self.message["author"] or self.last_author or "").strip()
            if author:
                self.last_author = author
            text = html_lib.unescape(self.message["text"]).strip()
            if text or author:
                self.rows.append((self.message["id"] or None, author or None,
                                  self.message["date"], text, self.chat_name))
            self.message = None
            self.message_depth = None
            self.capture = None
            self.depth = 0
            return
        self.depth = max(0, self.depth - 1)

    def handle_data(self, data):
        if self.message is None or not self.capture:
            return
        self.message[self.capture[0]] += data


def _html_message_rows(path: Path, resource_id: str):
    """Parse Telegram HTML in bounded chunks instead of reading the whole file."""
    try:
        handle = path.open("r", encoding="utf-8-sig")
    except OSError:
        raise
    with handle:
        parser = _TelegramHTMLParser(path.stem)
        while True:
            chunk = handle.read(64 * 1024)
            if not chunk:
                break
            parser.feed(chunk)
            rows, parser.rows = parser.rows, []
            for message_id, author, date, body, chat in rows:
                yield (resource_id, message_id, None, author, date, body, chat, None)
        parser.close()
        for message_id, author, date, body, chat in parser.rows:
            yield (resource_id, message_id, None, author, date, body, chat, None)



def _zip_message_rows(path: Path, resource_id: str):
    """Stream selected Telegram ZIP members directly; no temporary full extraction."""
    import ijson
    import io

    with zipfile.ZipFile(path) as archive:
        entries = [item for item in archive.infolist() if not item.is_dir()]
        if len(entries) > 10000:
            raise ValueError("Archive ZIP trop complexe : limite de 10 000 fichiers.")
        json_entries = [x for x in entries if Path(x.filename).name.lower() == "result.json"]
        if not json_entries:
            json_entries = [x for x in entries if x.filename.lower().endswith(".json")]
        selected_json = json_entries
        if selected_json:
            selected = selected_json
        else:
            selected = [x for x in entries if Path(x.filename).name.lower() == "messages.html"]
            if not selected:
                selected = [x for x in entries if x.filename.lower().endswith((".html", ".htm"))]
        if not selected:
            raise ValueError("Aucun result.json ni fichier HTML de conversation trouvé dans cette archive Telegram.")
        if sum(x.file_size for x in selected) > MAX_EXTRACTED_BYTES:
            raise ValueError("Fichiers à traiter trop volumineux (limite : 500 Mo).")
        for item in selected:
            name = item.filename.replace("\\\\", "/")
            if name.startswith("/") or ".." in Path(name).parts or ((item.external_attr >> 16) & 0o170000) == 0o120000:
                raise ValueError("Archive ZIP invalide : chemin ou type de fichier interdit.")
            if item.flag_bits & 0x1:
                raise ValueError("Archive ZIP chiffrée non prise en charge.")

        if selected_json:
            for item in selected_json:
                with archive.open(item, "r") as source:
                    prefix, title = None, Path(item.filename).stem
                    for pfx, event, value in ijson.parse(source):
                        if pfx in {"name", "title", "chat.name"} and event in {"string", "number"}:
                            title = str(value)
                        if pfx == "" and event == "start_array":
                            prefix = "item"
                            break
                        if pfx == "messages" and event == "start_array":
                            prefix = "messages.item"
                            break
                    if prefix is None:
                        continue
                    source.seek(0)
                    for message in ijson.items(source, prefix):
                        if isinstance(message, dict):
                            yield from _message_rows({"name": title, "messages": [message]}, resource_id)
        else:
            for item in selected:
                with archive.open(item, "r") as raw:
                    stream = io.TextIOWrapper(raw, encoding="utf-8-sig", errors="replace")
                    parser = _TelegramHTMLParser(Path(item.filename).stem)
                    while True:
                        chunk = stream.read(64 * 1024)
                        if not chunk:
                            break
                        parser.feed(chunk)
                        rows, parser.rows = parser.rows, []
                        for message_id, author, date, body, chat in rows:
                            yield (resource_id, message_id, None, author, date, body, chat, None)
                    parser.close()
                    for message_id, author, date, body, chat in parser.rows:
                        yield (resource_id, message_id, None, author, date, body, chat, None)


def _supabase_resource_patch(owner_id: str, resource_id: str, values: dict[str, Any]) -> None:
    hybrid.rest("PATCH", "orvyn_resources",
                params={"owner_id": f"eq.{owner_id}", "resource_id": f"eq.{resource_id}"},
                json=values, prefer="return=minimal")


def _index_neon_resource(resource: dict[str, Any]) -> None:
    """Index a Neon-backed archive using only ephemeral /tmp storage."""
    owner_id = str(resource["owner_id"])
    resource_id = str(resource["resource_id"])
    prefix = str(resource["storage_path"]).rstrip("/")
    filename = str(resource["filename"])
    suffix = Path(filename).suffix.lower()
    temporary_path = None
    try:
        # A worker restart restarts the remote import from zero; delete partial batches first
        # so retries never duplicate messages.
        hybrid.rest("DELETE", "orvyn_messages",
                    params={"owner_id": f"eq.{owner_id}", "resource_id": f"eq.{resource_id}"})
        _supabase_resource_patch(owner_id, resource_id, {
            "status": "indexing", "processed_count": 0, "message_count": 0,
            "progress_phase": "Téléchargement temporaire depuis Neon", "error": None,
        })
        parts = hybrid.storage_list(prefix + "/parts")
        indexed_parts = []
        for item in parts:
            name = str(item.get("name") or "")
            leaf = name.rsplit("/", 1)[-1]
            if leaf.endswith(".part") and leaf[:-5].isdigit():
                indexed_parts.append((int(leaf[:-5]), item))
        indexed_parts.sort(key=lambda pair: pair[0])
        if not indexed_parts:
            raise ValueError("Aucun bloc de fichier trouvé dans Neon Object Storage.")
        handle = tempfile.NamedTemporaryFile(prefix="orvyn-", suffix=suffix, delete=False)
        temporary_path = Path(handle.name)
        written = 0
        with handle:
            for expected_index, (part_index, _item) in enumerate(indexed_parts):
                if part_index != expected_index:
                    raise ValueError("Un ou plusieurs blocs de l’archive sont manquants.")
                data = hybrid.storage_download(f"{prefix}/parts/{part_index}.part")
                handle.write(data)
                written += len(data)
        if written != int(resource["size_bytes"]):
            raise ValueError("La taille reconstituée ne correspond pas à la taille annoncée.")
        if suffix == ".zip":
            rows = _zip_message_rows(temporary_path, resource_id)
        elif suffix == ".json":
            rows = _json_message_rows(temporary_path, resource_id)
        elif suffix in {".html", ".htm"}:
            rows = _html_message_rows(temporary_path, resource_id)
        else:
            raise ValueError("Format non pris en charge. Importe un export Telegram ZIP, JSON ou HTML.")
        _supabase_resource_patch(owner_id, resource_id, {"progress_phase": "Indexation des messages"})
        batch = []
        count = 0
        for row in rows:
            batch.append({
                "owner_id": owner_id,
                "resource_id": resource_id,
                "message_id": row[1],
                "author_id": row[2],
                "author": row[3],
                "message_date": _normalize_message_date(row[4]),
                "text_content": row[5] or "",
                "chat": row[6],
                "reply_to": row[7],
            })
            if len(batch) >= 400:
                hybrid.rest("POST", "orvyn_messages", json=batch, prefer="return=minimal")
                count += len(batch)
                batch.clear()
                _supabase_resource_patch(owner_id, resource_id,
                                         {"processed_count": count, "message_count": count})
        if batch:
            hybrid.rest("POST", "orvyn_messages", json=batch, prefer="return=minimal")
            count += len(batch)
        if count == 0:
            raise ValueError("Aucun message Telegram reconnu dans ce fichier.")
        _supabase_resource_patch(owner_id, resource_id, {
            "message_count": count, "processed_count": count, "status": "ready",
            "progress_phase": "Terminé", "error": None,
        })
        logging.info("ORVYN Neon resource indexing completed: resource=%s messages=%s", resource_id, count)
    except Exception as exc:
        logging.exception("Neon resource indexing failed: owner=%s resource=%s", owner_id, resource_id)
        try:
            _supabase_resource_patch(owner_id, resource_id,
                                     {"status": "failed", "progress_phase": "Échec", "error": str(exc)[:500]})
        except Exception:
            logging.exception("Could not persist Neon indexing failure: %s", resource_id)
    finally:
        if temporary_path:
            temporary_path.unlink(missing_ok=True)


def build_router(current_user, data_dir: Path) -> APIRouter:
    def _index_resource(user_id: str, resource_id: str, filename: str, size: int, root: Path, original: Path, suffix: str):
        conn = _db(data_dir, user_id)
        try:
            state = conn.execute("SELECT status, processed_count FROM resources WHERE id=?", (resource_id,)).fetchone()
            if not state:
                raise ValueError("Ressource introuvable dans l'index.")
            # A restart keeps committed 500-message batches and resumes from its checkpoint.
            if state["status"] == "indexing":
                resume_at = int(state["processed_count"] or 0)
            else:
                conn.execute("DELETE FROM messages WHERE resource_id=?", (resource_id,))
                conn.execute("UPDATE resources SET message_count=0, processed_count=0 WHERE id=?", (resource_id,))
                resume_at = 0
            conn.execute("UPDATE resources SET status='indexing', progress_phase=? WHERE id=?",
                         ("Reprise de l’indexation" if resume_at else ("Lecture progressive du ZIP" if suffix == ".zip" else "Lecture du fichier"), resource_id))
            conn.commit()
            if suffix == ".json":
                rows = _json_message_rows(original, resource_id)
            elif suffix in {".html", ".htm"}:
                rows = _html_message_rows(original, resource_id)
            elif suffix == ".zip":
                rows = _zip_message_rows(original, resource_id)
            else:
                raise ValueError("Format non pris en charge. Importe un export Telegram ZIP, JSON ou HTML.")
            conn.execute("UPDATE resources SET progress_phase='Extraction et indexation' WHERE id=?", (resource_id,))
            conn.commit()
            count = resume_at
            skipped = 0
            batch = []
            for row in rows:
                if skipped < resume_at:
                    skipped += 1
                    continue
                batch.append(row)
                if len(batch) >= 500:
                    conn.executemany("INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)", batch)
                    count += len(batch)
                    batch.clear()
                    conn.execute("UPDATE resources SET processed_count=?, message_count=?, progress_phase='Indexation des messages' WHERE id=?",
                                 (count, count, resource_id))
                    conn.commit()
            if batch:
                conn.executemany("INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)", batch)
                count += len(batch)
            if count == 0:
                raise ValueError("Aucun message Telegram reconnu dans ce fichier. Vérifie qu’il s’agit d’un export HTML Telegram Desktop ou d’un export JSON.")
            conn.execute("UPDATE resources SET message_count=?, processed_count=?, status='ready', progress_phase='Terminé', error=NULL WHERE id=?",
                         (count, count, resource_id))
            conn.commit()
            logging.info("ORVYN resource indexing completed: resource=%s messages=%s", resource_id, count)
            # Secondary global publication must not invalidate a completed private import.
            try:
                _sync_global_resource(data_dir, user_id, resource_id)
            except Exception:
                logging.exception("Global index publication deferred after successful import: %s", resource_id)
            return
        except Exception as exc:
            logging.exception("Resource indexing failed: user=%s resource=%s filename=%s", user_id, resource_id, filename)
            try:
                conn.execute("UPDATE resources SET status='failed', progress_phase='Échec', error=? WHERE id=?", (str(exc)[:500], resource_id))
                conn.commit()
            except Exception:
                logging.exception("Could not persist ORVYN indexing failure: %s", resource_id)
        finally:
            conn.close()

    async def recover_interrupted_indexing():
        """Resume durable imports left in 'indexing' when a Railway process restarted."""
        resources_root = data_dir / "resources"
        if not resources_root.exists():
            return
        resumed = 0
        for user_root in resources_root.iterdir():
            if not user_root.is_dir():
                continue
            database = user_root / "index.sqlite3"
            if not database.is_file():
                continue
            try:
                conn = sqlite3.connect(database, timeout=10)
                conn.row_factory = sqlite3.Row
                pending = conn.execute(
                    "SELECT id,filename,size_bytes FROM resources WHERE status='indexing'"
                ).fetchall()
                conn.close()
            except Exception:
                logging.exception("Could not inspect pending ORVYN imports: %s", database)
                continue
            for row in pending:
                resource_id = str(row["id"])
                try:
                    root, original = _paths(data_dir, user_root.name, resource_id)
                    if not original.is_file():
                        conn = _db(data_dir, user_root.name)
                        try:
                            conn.execute(
                                "UPDATE resources SET status='failed',error=? WHERE id=?",
                                ("Fichier original introuvable après redémarrage du serveur.", resource_id),
                            )
                            conn.commit()
                        finally:
                            conn.close()
                        continue
                    suffix = Path(row["filename"]).suffix.lower()
                    if suffix not in {".zip", ".json", ".html", ".htm"}:
                        continue
                    task = asyncio.create_task(asyncio.to_thread(
                        _index_resource, user_root.name, resource_id, row["filename"],
                        row["size_bytes"], root, original, suffix
                    ))
                    _RECOVERY_TASKS.add(task)
                    task.add_done_callback(_RECOVERY_TASKS.discard)
                    resumed += 1
                    logging.info("Resumed interrupted ORVYN indexing: resource=%s filename=%s", resource_id, row["filename"])
                except Exception:
                    logging.exception("Could not resume ORVYN resource: %s", resource_id)
        if resumed:
            logging.info("ORVYN startup recovery queued %s interrupted resource(s)", resumed)

    async def process_queued_resources() -> int:
        """Process Neon-backed imports first, then legacy Railway imports."""
        try:
            remote_rows, _ = hybrid.rest(
                "GET", "orvyn_resources",
                params={"select": "resource_id,owner_id,filename,size_bytes,status,storage_path,storage_backend",
                        "storage_backend": "eq.neon", "status": "in.(queued,indexing)",
                        "order": "imported_at.asc", "limit": "1"},
            )
            if remote_rows:
                item = remote_rows[0]
                _supabase_resource_patch(str(item["owner_id"]), str(item["resource_id"]),
                                         {"status": "indexing", "progress_phase": "Worker Neon : préparation"})
                await asyncio.to_thread(_index_neon_resource, item)
                return 1
        except Exception:
            logging.exception("ORVYN Neon queue check failed")
            return 0
        resources_root = data_dir / "resources"
        if not resources_root.exists():
            return 0
        for user_root in resources_root.iterdir():
            if not user_root.is_dir():
                continue
            database = user_root / "index.sqlite3"
            if not database.is_file():
                continue
            try:
                conn = _db(data_dir, user_root.name)
                try:
                    row = conn.execute(
                        "SELECT id,filename,size_bytes,status FROM resources "
                        "WHERE status IN ('queued','indexing') ORDER BY imported_at LIMIT 1"
                    ).fetchone()
                    if not row:
                        continue
                    # Fresh queue entries rebuild cleanly; interrupted indexing keeps
                    # its committed 500-message checkpoint and resumes without duplicates.
                    if row["status"] == "queued":
                        conn.execute("DELETE FROM messages WHERE resource_id=?", (row["id"],))
                        conn.execute(
                            "UPDATE resources SET message_count=0,processed_count=0 WHERE id=?",
                            (row["id"],),
                        )
                    conn.execute(
                        "UPDATE resources SET status='indexing',progress_phase='Worker : préparation' WHERE id=?",
                        (row["id"],),
                    )
                    conn.commit()
                    resource_id = str(row["id"])
                    filename = str(row["filename"])
                    size = int(row["size_bytes"])
                finally:
                    conn.close()
                root, original = _paths(data_dir, user_root.name, resource_id)
                if not original.is_file():
                    conn = _db(data_dir, user_root.name)
                    try:
                        conn.execute(
                            "UPDATE resources SET status='failed',progress_phase='Échec',error=? WHERE id=?",
                            ("Fichier original introuvable après redémarrage du worker.", resource_id),
                        )
                        conn.commit()
                    finally:
                        conn.close()
                    return 1
                suffix = Path(filename).suffix.lower()
                if suffix not in {".zip", ".json", ".html", ".htm"}:
                    continue
                await asyncio.to_thread(
                    _index_resource, user_root.name, resource_id, filename, size, root, original, suffix
                )
                return 1
            except Exception:
                logging.exception("ORVYN worker could not process queued resource in %s", user_root)
                return 1
        return 0

    global _RECOVERY_CALLBACK, _WORKER_CALLBACK
    _RECOVERY_CALLBACK = recover_interrupted_indexing
    _WORKER_CALLBACK = process_queued_resources

    async def upload(
        background_tasks: BackgroundTasks,
        file: UploadFile = File(...),
        user_id: str = Depends(current_user),
    ):
        filename = Path(file.filename or "export.json").name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".html", ".htm", ".zip"}:
            raise HTTPException(status_code=415, detail="Importe un export Telegram ZIP, JSON ou HTML (.zip, .json, .html, .htm).")
        resource_id = str(uuid.uuid4())
        root, original = _paths(data_dir, user_id, resource_id)
        root.mkdir(parents=True, exist_ok=True)
        try:
            size = await _save_upload(file, original)
            conn = _db(data_dir, user_id)
            try:
                conn.execute(
                    "INSERT INTO resources(id,filename,size_bytes,message_count,imported_at,status,error) VALUES(?,?,?,?,?,?,NULL)",
                    (resource_id, filename, size, 0, datetime.now(timezone.utc).isoformat(), "indexing"),
                )
                conn.commit()
            finally:
                conn.close()
            pass  # Dedicated worker claims this durable queue item.
            return {"id": resource_id, "filename": filename, "size_bytes": size, "message_count": 0, "status": "indexing"}
        except Exception:
            shutil.rmtree(root, ignore_errors=True)
            raise
        finally:
            await file.close()

    def _upload_root(user_id: str, upload_id: str) -> Path:
        try:
            uid, upid = str(uuid.UUID(user_id)), str(uuid.UUID(upload_id))
        except ValueError:
            raise HTTPException(status_code=400, detail="Identifiant d’envoi invalide.") from None
        return data_dir / "resource_uploads" / uid / upid

    def _cleanup_upload_sessions(user_root: Path, max_age_seconds: int = 7 * 24 * 60 * 60) -> None:
        """Bound abandoned multipart storage without touching recent uploads."""
        import time as _time
        cutoff = _time.time() - max_age_seconds
        try:
            folders = list(user_root.iterdir())
        except OSError:
            return
        for folder in folders:
            if folder.is_dir():
                try:
                    if folder.stat().st_mtime < cutoff:
                        shutil.rmtree(folder, ignore_errors=True)
                except OSError:
                    continue

    def _assemble_upload(parts: Path, destination: Path, size: int, count: int) -> None:
        """Assemble chunks off the event loop and atomically publish the final file."""
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_name(destination.name + ".assembling-" + uuid.uuid4().hex)
        written = 0
        try:
            with temporary.open("xb") as target:
                for index in range(count):
                    with (parts / (str(index) + ".part")).open("rb") as source:
                        while True:
                            chunk = source.read(CHUNK_SIZE)
                            if not chunk:
                                break
                            target.write(chunk)
                            written += len(chunk)
                            if written > size:
                                raise ValueError("La taille reconstituée dépasse la taille annoncée.")
                target.flush()
                os.fsync(target.fileno())
            if written != size:
                raise ValueError("La taille reçue ne correspond pas au fichier envoyé.")
            os.replace(temporary, destination)
        except Exception:
            temporary.unlink(missing_ok=True)
            raise

    def _read_upload_meta(root: Path) -> dict[str, Any]:
        try:
            return json.loads((root / "upload.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raise HTTPException(status_code=404, detail="Envoi introuvable ou expiré.") from None

    async def init_upload(body: UploadInit, user_id: str = Depends(current_user)):
        filename = Path(body.filename).name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".html", ".htm", ".zip"}:
            raise HTTPException(status_code=415, detail="Importe un export Telegram ZIP, JSON ou HTML (.zip, .json, .html, .htm).")
        user_root = data_dir / "resource_uploads" / str(uuid.UUID(user_id))
        user_root.mkdir(parents=True, exist_ok=True)
        # Reuse a still-valid upload for the same exact file, enabling resume after reload.
        _cleanup_upload_sessions(user_root)
        for folder in user_root.iterdir():
            if not folder.is_dir():
                continue
            try:
                meta = _read_upload_meta(folder)
            except HTTPException:
                continue
            if meta.get("completed_resource_id"):
                continue
            if (meta.get("filename"), meta.get("size_bytes"), meta.get("last_modified")) == (filename, body.size_bytes, body.last_modified):
                parts = sorted(int(p.stem) for p in (folder / "parts").glob("*.part") if p.stem.isdigit())
                return {"upload_id": folder.name, "chunk_size": int(meta.get("chunk_size", 4 * 1024 * 1024)), "uploaded_chunks": parts, "resumed": True}
        upload_id = str(uuid.uuid4())
        root = user_root / upload_id
        (root / "parts").mkdir(parents=True, exist_ok=True)
        meta = {"filename": filename, "size_bytes": body.size_bytes, "last_modified": body.last_modified,
                "chunk_size": UPLOAD_PART_BYTES, "created_at": datetime.now(timezone.utc).isoformat()}
        (root / "upload.json").write_text(json.dumps(meta), encoding="utf-8")
        return {"upload_id": upload_id, "chunk_size": UPLOAD_PART_BYTES, "uploaded_chunks": [], "resumed": False}

    async def list_uploads(user_id: str = Depends(current_user)):
        user_root = data_dir / "resource_uploads" / str(uuid.UUID(user_id))
        result = []
        if user_root.exists():
            _cleanup_upload_sessions(user_root)
            for folder in user_root.iterdir():
                if not folder.is_dir():
                    continue
                try:
                    meta = _read_upload_meta(folder)
                    if meta.get("completed_resource_id"):
                        continue
                    parts = sorted(int(p.stem) for p in (folder / "parts").glob("*.part") if p.stem.isdigit())
                    result.append({"upload_id": folder.name, "filename": meta["filename"], "size_bytes": meta["size_bytes"],
                                   "last_modified": meta.get("last_modified", 0), "chunk_size": int(meta.get("chunk_size", 4 * 1024 * 1024)), "uploaded_chunks": parts})
                except (HTTPException, KeyError):
                    continue
        return {"uploads": result}

    async def put_upload_chunk(upload_id: str, index: int, request: Request, user_id: str = Depends(current_user)):
        root = _upload_root(user_id, upload_id)
        meta = _read_upload_meta(root)
        if index < 0:
            raise HTTPException(status_code=400, detail="Numéro de bloc invalide.")
        chunk_size = int(meta.get("chunk_size", 4 * 1024 * 1024))
        total_chunks = (int(meta["size_bytes"]) + chunk_size - 1) // chunk_size
        if index >= total_chunks:
            raise HTTPException(status_code=416, detail="Bloc hors limites.")
        expected = min(chunk_size, int(meta["size_bytes"]) - index * chunk_size)
        part_path = root / "parts" / f"{index}.part"
        # Unique temporary paths prevent concurrent retries from truncating each other.
        temp_path = part_path.with_name(part_path.name + "." + uuid.uuid4().hex + ".tmp")
        written = 0
        try:
            with temp_path.open("xb") as target:
                async for data in request.stream():
                    written += len(data)
                    if written > expected:
                        raise HTTPException(status_code=413, detail="Bloc trop volumineux.")
                    target.write(data)
                target.flush()
                os.fsync(target.fileno())
            if written != expected:
                raise HTTPException(status_code=400, detail="Bloc incomplet. Réessaie cet envoi.")
            os.replace(temp_path, part_path)
        except Exception:
            temp_path.unlink(missing_ok=True)
            raise
        return {"received": True, "index": index, "bytes": written}

    async def complete_upload(upload_id: str, background_tasks: BackgroundTasks, user_id: str = Depends(current_user)):
        root = _upload_root(user_id, upload_id)
        lock_path = root / ".complete.lock"
        if not root.is_dir():
            raise HTTPException(status_code=404, detail="Envoi introuvable ou expiré.")
        with lock_path.open("a+") as lock_handle:
            try:
                fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise HTTPException(status_code=409, detail="Finalisation déjà en cours. Réessaie dans quelques secondes.") from None
            meta = _read_upload_meta(root)
            if meta.get("completed_resource_id"):
                resource_id = str(meta["completed_resource_id"])
                return {"id": resource_id, "filename": meta["filename"], "size_bytes": int(meta["size_bytes"]), "message_count": 0, "status": "indexing"}
            size = int(meta["size_bytes"])
            chunk_size = int(meta.get("chunk_size", UPLOAD_PART_BYTES))
            count = (size + chunk_size - 1) // chunk_size
            parts = root / "parts"
            missing = [i for i in range(count) if not (parts / (str(i) + ".part")).is_file() or (parts / (str(i) + ".part")).stat().st_size != min(chunk_size, size - i * chunk_size)]
            if missing:
                raise HTTPException(status_code=409, detail={"message": "Certains blocs manquent ou sont incomplets.", "missing_chunks": missing[:100]})
            # Stable IDs close the crash window between inserting the resource
            # row and persisting the upload's completion marker.
            resource_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "orvyn-upload:" + str(uuid.UUID(user_id)) + ":" + upload_id))
            resource_root, original = _paths(data_dir, user_id, resource_id)
            resource_root.mkdir(parents=True, exist_ok=True)
            resource_registered = False
            try:
                conn = _db(data_dir, user_id)
                try:
                    existing = conn.execute("SELECT id FROM resources WHERE id=?", (resource_id,)).fetchone()
                finally:
                    conn.close()
                resource_registered = bool(existing)
                if not existing:
                    await asyncio.to_thread(_assemble_upload, parts, original, size, count)
                    conn = _db(data_dir, user_id)
                    try:
                        conn.execute("INSERT OR IGNORE INTO resources(id,filename,size_bytes,message_count,imported_at,status,error) VALUES(?,?,?,?,?,?,NULL)",
                                     (resource_id, meta["filename"], size, 0, datetime.now(timezone.utc).isoformat(), "indexing"))
                        conn.commit()
                        resource_registered = True
                    finally:
                        conn.close()
                meta["completed_resource_id"] = resource_id
                meta["completed_at"] = datetime.now(timezone.utc).isoformat()
                temporary_meta = root / ("upload." + uuid.uuid4().hex + ".tmp")
                temporary_meta.write_text(json.dumps(meta), encoding="utf-8")
                os.replace(temporary_meta, root / "upload.json")
                return {"id": resource_id, "filename": meta["filename"], "size_bytes": size, "message_count": 0, "status": "indexing"}
            except Exception:
                if not resource_registered:
                    shutil.rmtree(resource_root, ignore_errors=True)
                raise
            finally:
                fcntl.flock(lock_handle.fileno(), fcntl.LOCK_UN)

    async def list_resources(user_id: str = Depends(current_user)):
        # Never launch a potentially large archive import inside the API process.
        # A dedicated worker must claim pending resources so Telegram endpoints
        # remain available even when an archive is malformed or memory-heavy.
        conn = _db(data_dir, user_id)
        try:
            rows = conn.execute("SELECT * FROM resources ORDER BY imported_at DESC").fetchall()
            return {"resources": [dict(row) for row in rows]}
        finally:
            conn.close()

    async def search_messages(
        resource_id: str,
        q: str = Query(default="", max_length=200),
        author: str = Query(default="", max_length=100),
        limit: int = Query(default=50, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
        user_id: str = Depends(current_user),
    ):
        conn = _db(data_dir, user_id)
        try:
            exists = conn.execute("SELECT id FROM resources WHERE id=?", (resource_id,)).fetchone()
            if not exists:
                raise HTTPException(status_code=404, detail="Ressource introuvable.")
            clauses, params = ["resource_id=?"], [resource_id]
            if q.strip():
                clauses.append("text LIKE ?")
                params.append("%" + q.strip().replace("%", "\\%").replace("_", "\\_") + "%")
            if author.strip():
                clauses.append("(author LIKE ? OR author_id=?)")
                params.extend(["%" + author.strip() + "%", author.strip()])
            where = " AND ".join(clauses)
            total = conn.execute(f"SELECT COUNT(*) FROM messages WHERE {where}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT message_id,author_id,author,date,text,chat,reply_to FROM messages WHERE {where} ORDER BY date DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
            return {"total": total, "messages": [dict(row) for row in rows]}
        finally:
            conn.close()


    async def search_global_messages(
        q: str = Query(default="", max_length=200),
        author: str = Query(default="", max_length=100),
        chat: str = Query(default="", max_length=160),
        limit: int = Query(default=50, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
        user_id: str = Depends(current_user),
    ):
        """Search all imported Telegram archives in ORVYN's shared index."""
        conn = _global_db(data_dir)
        try:
            clauses, params = ["1=1"], []
            if q.strip():
                clauses.append("instr(lower(text), lower(?)) > 0")
                params.append(q.strip())
            if author.strip():
                clauses.append("(author LIKE ? OR author_id=?)")
                params.extend(["%" + author.strip() + "%", author.strip()])
            if chat.strip():
                clauses.append("chat LIKE ?")
                params.append("%" + chat.strip() + "%")
            where = " AND ".join(clauses)
            total = conn.execute("SELECT COUNT(*) FROM global_messages WHERE " + where, params).fetchone()[0]
            rows = conn.execute(
                """SELECT owner_id,resource_id,message_id,author_id,author,date,text,chat,reply_to
                FROM global_messages WHERE """ + where + " ORDER BY date DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
            return {
                "scope": "shared_all_archives",
                "total": total,
                "limit": limit,
                "offset": offset,
                "messages": [dict(row) for row in rows],
            }
        finally:
            conn.close()

    async def reindex_resource(resource_id: str, background_tasks: BackgroundTasks, user_id: str = Depends(current_user)):
        conn = _db(data_dir, user_id)
        try:
            row = conn.execute("SELECT filename,size_bytes,status FROM resources WHERE id=?", (resource_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Ressource introuvable.")
            root, original = _paths(data_dir, user_id, resource_id)
            if not original.exists():
                raise HTTPException(status_code=404, detail="Fichier original introuvable sur le serveur. Supprime cette ressource et importe à nouveau le fichier JSON ou HTML.")
            suffix = Path(row["filename"]).suffix.lower()
            if suffix not in {".json", ".html", ".htm", ".zip"}:
                raise HTTPException(status_code=415, detail="Seuls les fichiers ZIP, JSON et HTML peuvent être réindexés.")
            conn.execute("DELETE FROM messages WHERE resource_id=?", (resource_id,))
            conn.execute("UPDATE resources SET status='indexing', message_count=0, processed_count=0, progress_phase='En attente du worker ZIP', error=NULL WHERE id=?", (resource_id,))
            conn.commit()
            pass  # Dedicated worker claims this durable queue item.
            return {"id": resource_id, "status": "indexing"}
        finally:
            conn.close()

    async def delete_resource(resource_id: str, user_id: str = Depends(current_user)):
        root, _ = _paths(data_dir, user_id, resource_id)
        conn = _db(data_dir, user_id)
        try:
            conn.execute("DELETE FROM messages WHERE resource_id=?", (resource_id,))
            conn.execute("DELETE FROM resources WHERE id=?", (resource_id,))
            conn.commit()
        finally:
            conn.close()
        shared = _global_db(data_dir)
        try:
            shared.execute("DELETE FROM global_messages WHERE owner_id=? AND resource_id=?", (str(uuid.UUID(user_id)), resource_id))
            shared.execute("DELETE FROM global_resources WHERE owner_id=? AND resource_id=?", (str(uuid.UUID(user_id)), resource_id))
            shared.commit()
        finally:
            shared.close()
        shutil.rmtree(root, ignore_errors=True)
        return {"deleted": True}


    # New resources and resumable upload sessions live entirely in Supabase.
    async def hybrid_upload(file: UploadFile = File(...), user_id: str = Depends(current_user)):
        filename = Path(file.filename or "export.json").name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".html", ".htm", ".zip"}:
            raise HTTPException(status_code=415, detail="Importe un export Telegram ZIP, JSON ou HTML.")
        resource_id = str(uuid.uuid4())
        prefix = f"resources/{str(uuid.UUID(user_id))}/{resource_id}"
        size = 0
        index = 0
        try:
            while True:
                data = await file.read(UPLOAD_PART_BYTES)
                if not data:
                    break
                size += len(data)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Fichier trop volumineux (limite : 250 Mo).")
                await asyncio.to_thread(hybrid.storage_upload, f"{prefix}/parts/{index}.part", data)
                index += 1
            if not size:
                raise HTTPException(status_code=400, detail="Fichier vide.")
            hybrid.rest("POST", "orvyn_resources", json={
                "resource_id": resource_id, "owner_id": str(uuid.UUID(user_id)),
                "filename": filename, "size_bytes": size, "message_count": 0,
                "imported_at": datetime.now(timezone.utc).isoformat(), "status": "indexing",
                "storage_backend": "neon", "storage_path": prefix,
                "processed_count": 0, "progress_phase": "En attente du worker",
            }, prefer="return=minimal")
            return {"id": resource_id, "filename": filename, "size_bytes": size,
                    "message_count": 0, "status": "indexing"}
        except Exception:
            logging.exception("Neon direct upload failed")
            try:
                await asyncio.to_thread(hybrid.storage_delete_prefix, prefix)
            except Exception:
                logging.exception("Could not clean up a failed Neon direct upload: %s", resource_id)
            raise
        finally:
            await file.close()

    async def hybrid_init_upload(body: UploadInit, user_id: str = Depends(current_user)):
        filename = Path(body.filename).name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".html", ".htm", ".zip"}:
            raise HTTPException(status_code=415, detail="Importe un export Telegram ZIP, JSON ou HTML.")
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_uploads", params={
            "select": "*", "owner_id": f"eq.{owner}", "completed_resource_id": "is.null",
            "order": "uploaded_at.desc", "limit": "100",
        })
        for row in rows:
            if (row["filename"], int(row["size_bytes"]), int(row.get("last_modified") or 0)) == (filename, body.size_bytes, body.last_modified):
                files = await asyncio.to_thread(hybrid.storage_list, row["storage_path"] + "/parts")
                uploaded = sorted(int(str(x.get("name", "")).rsplit("/", 1)[-1][:-5])
                                  for x in files if str(x.get("name", "")).rsplit("/", 1)[-1].endswith(".part")
                                  and str(x.get("name", "")).rsplit("/", 1)[-1][:-5].isdigit())
                return {"upload_id": row["upload_id"], "chunk_size": int(row["chunk_size"]),
                        "uploaded_chunks": uploaded, "resumed": True}
        upload_id = str(uuid.uuid4())
        prefix = f"uploads/{owner}/{upload_id}"
        hybrid.rest("POST", "orvyn_uploads", json={
            "upload_id": upload_id, "owner_id": owner, "filename": filename,
            "size_bytes": body.size_bytes, "last_modified": body.last_modified,
            "chunk_size": UPLOAD_PART_BYTES, "storage_path": prefix,
        }, prefer="return=minimal")
        return {"upload_id": upload_id, "chunk_size": UPLOAD_PART_BYTES,
                "uploaded_chunks": [], "resumed": False}

    async def hybrid_list_uploads(user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_uploads", params={
            "select": "*", "owner_id": f"eq.{owner}", "completed_resource_id": "is.null",
            "order": "uploaded_at.desc", "limit": "100",
        })
        result = []
        for row in rows:
            files = await asyncio.to_thread(hybrid.storage_list, row["storage_path"] + "/parts")
            uploaded = sorted(int(str(x.get("name", "")).rsplit("/", 1)[-1][:-5])
                              for x in files if str(x.get("name", "")).rsplit("/", 1)[-1].endswith(".part")
                              and str(x.get("name", "")).rsplit("/", 1)[-1][:-5].isdigit())
            result.append({"upload_id": row["upload_id"], "filename": row["filename"],
                           "size_bytes": int(row["size_bytes"]), "last_modified": int(row.get("last_modified") or 0),
                           "chunk_size": int(row["chunk_size"]), "uploaded_chunks": uploaded})
        # Keep already-started legacy Railway upload sessions resumable after rollout.
        legacy_root = data_dir / "resource_uploads" / owner
        if legacy_root.exists():
            legacy = await list_uploads(user_id)
            result.extend(legacy.get("uploads", []))
        return {"uploads": result}

    async def hybrid_put_upload_chunk(upload_id: str, index: int, request: Request,
                                      user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_uploads", params={
            "select": "*", "upload_id": f"eq.{upload_id}", "owner_id": f"eq.{owner}", "limit": "1",
        })
        if not rows:
            return await put_upload_chunk(upload_id, index, request, user_id)
        row = rows[0]
        chunk_size = int(row["chunk_size"])
        size = int(row["size_bytes"])
        count = (size + chunk_size - 1) // chunk_size
        if index < 0 or index >= count:
            raise HTTPException(status_code=416, detail="Bloc hors limites.")
        expected = min(chunk_size, size - index * chunk_size)
        data = bytearray()
        async for part in request.stream():
            data.extend(part)
            if len(data) > expected:
                raise HTTPException(status_code=413, detail="Bloc trop volumineux.")
        if len(data) != expected:
            raise HTTPException(status_code=400, detail="Bloc incomplet. Réessaie cet envoi.")
        await asyncio.to_thread(hybrid.storage_upload,
                                f"{row['storage_path']}/parts/{index}.part", bytes(data))
        return {"received": True, "index": index, "bytes": len(data)}

    async def hybrid_complete_upload(upload_id: str, user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_uploads", params={
            "select": "*", "upload_id": f"eq.{upload_id}", "owner_id": f"eq.{owner}", "limit": "1",
        })
        if not rows:
            return await complete_upload(upload_id, BackgroundTasks(), user_id)
        meta = rows[0]
        if meta.get("completed_resource_id"):
            rid = str(meta["completed_resource_id"])
            return {"id": rid, "filename": meta["filename"], "size_bytes": int(meta["size_bytes"]),
                    "message_count": 0, "status": "indexing"}
        size, chunk_size = int(meta["size_bytes"]), int(meta["chunk_size"])
        count = (size + chunk_size - 1) // chunk_size
        files = await asyncio.to_thread(hybrid.storage_list, meta["storage_path"] + "/parts")
        by_index = {}
        for item in files:
            leaf = str(item.get("name", "")).rsplit("/", 1)[-1]
            if leaf.endswith(".part") and leaf[:-5].isdigit():
                by_index[int(leaf[:-5])] = item
        missing = [i for i in range(count) if i not in by_index]
        if missing:
            raise HTTPException(status_code=409, detail={"message": "Certains blocs manquent.", "missing_chunks": missing[:100]})
        for i in range(count):
            meta_size = by_index[i].get("size")
            expected = min(chunk_size, size - i * chunk_size)
            if meta_size is not None and int(meta_size) != expected:
                raise HTTPException(status_code=409, detail={"message": "Un bloc est incomplet.", "missing_chunks": [i]})
        resource_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "orvyn-upload:" + owner + ":" + upload_id))
        prefix = str(meta["storage_path"])
        hybrid.rest("POST", "orvyn_resources", json={
            "resource_id": resource_id, "owner_id": owner, "filename": meta["filename"],
            "size_bytes": size, "message_count": 0,
            "imported_at": datetime.now(timezone.utc).isoformat(), "status": "indexing",
            "storage_backend": "neon", "storage_path": prefix,
            "processed_count": 0, "progress_phase": "En attente du worker",
        }, prefer="resolution=merge-duplicates,return=minimal")
        hybrid.rest("PATCH", "orvyn_uploads",
                    params={"upload_id": f"eq.{upload_id}", "owner_id": f"eq.{owner}"},
                    json={"completed_resource_id": resource_id}, prefer="return=minimal")
        return {"id": resource_id, "filename": meta["filename"], "size_bytes": size,
                "message_count": 0, "status": "indexing"}

    async def hybrid_list_resources(user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        remote, _ = hybrid.rest("GET", "orvyn_resources", params={
            "select": "*", "owner_id": f"eq.{owner}", "storage_backend": "eq.neon",
            "order": "imported_at.desc", "limit": "1000",
        })
        legacy = []
        legacy_db = data_dir / "resources" / owner / "index.sqlite3"
        if legacy_db.is_file():
            conn = _legacy_db_readonly(data_dir, owner)
            try:
                legacy = [dict(row) for row in conn.execute("SELECT * FROM resources ORDER BY imported_at DESC").fetchall()]
            finally:
                conn.close()
        normalized = [{"id": x["resource_id"], "filename": x["filename"], "size_bytes": x["size_bytes"],
                       "message_count": x["message_count"], "imported_at": x["imported_at"],
                       "status": x["status"], "error": x.get("error"), "processed_count": x.get("processed_count", 0),
                       "progress_phase": x.get("progress_phase")} for x in remote]
        return {"resources": sorted(legacy + normalized, key=lambda x: x.get("imported_at") or "", reverse=True)}

    async def hybrid_search_messages(resource_id: str, q: str = Query(default="", max_length=200),
                                     author: str = Query(default="", max_length=100),
                                     limit: int = Query(default=50, ge=1, le=100),
                                     offset: int = Query(default=0, ge=0),
                                     user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        legacy_db = data_dir / "resources" / owner / "index.sqlite3"
        if legacy_db.is_file():
            conn = _legacy_db_readonly(data_dir, owner)
            try:
                if conn.execute("SELECT 1 FROM resources WHERE id=?", (resource_id,)).fetchone():
                    clauses, params = ["resource_id=?"], [resource_id]
                    if q.strip():
                        clauses.append("text LIKE ?")
                        params.append("%" + q.strip().replace("%", "\\%").replace("_", "\\_") + "%")
                    if author.strip():
                        clauses.append("(author LIKE ? OR author_id=?)")
                        params.extend(["%" + author.strip() + "%", author.strip()])
                    where = " AND ".join(clauses)
                    total = conn.execute(f"SELECT COUNT(*) FROM messages WHERE {where}", params).fetchone()[0]
                    rows = conn.execute(f"SELECT message_id,author_id,author,date,text,chat,reply_to FROM messages WHERE {where} ORDER BY date DESC LIMIT ? OFFSET ?",
                                         [*params, limit, offset]).fetchall()
                    return {"total": total, "messages": [dict(row) for row in rows]}
            finally:
                conn.close()
        params = {"select": "message_id,author_id,author,message_date,text_content,chat,reply_to",
                  "owner_id": f"eq.{owner}", "resource_id": f"eq.{resource_id}",
                  "order": "message_date.desc", "limit": str(limit), "offset": str(offset)}
        if q.strip():
            params["text_content"] = f"ilike.*{q.strip()}*"
        if author.strip():
            params["author"] = f"ilike.*{author.strip()}*"
        rows, headers = hybrid.rest("GET", "orvyn_messages", params=params, prefer="count=exact")
        total = int(headers.get("content-range", "*/0").split("/")[-1] or 0)
        return {"total": total, "messages": [{"message_id": x.get("message_id"), "author_id": x.get("author_id"),
                "author": x.get("author"), "date": x.get("message_date"), "text": x.get("text_content") or "",
                "chat": x.get("chat"), "reply_to": x.get("reply_to")} for x in rows]}

    async def hybrid_search_global_messages(q: str = Query(default="", max_length=200),
                                            author: str = Query(default="", max_length=100),
                                            chat: str = Query(default="", max_length=160),
                                            limit: int = Query(default=50, ge=1, le=100),
                                            offset: int = Query(default=0, ge=0),
                                            user_id: str = Depends(current_user)):
        params = {"select": "owner_id,resource_id,message_id,author_id,author,message_date,text_content,chat,reply_to",
                  "order": "message_date.desc", "limit": str(min(1000, limit + offset)), "offset": "0"}
        if q.strip():
            params["text_content"] = f"ilike.*{q.strip()}*"
        if author.strip():
            params["author"] = f"ilike.*{author.strip()}*"
        if chat.strip():
            params["chat"] = f"ilike.*{chat.strip()}*"
        remote, headers = hybrid.rest("GET", "orvyn_messages", params=params, prefer="count=exact")
        total = int(headers.get("content-range", "*/0").split("/")[-1] or 0)
        messages = [{"owner_id": x["owner_id"], "resource_id": x["resource_id"],
                     "message_id": x.get("message_id"), "author_id": x.get("author_id"),
                     "author": x.get("author"), "date": x.get("message_date"),
                     "text": x.get("text_content") or "", "chat": x.get("chat"), "reply_to": x.get("reply_to")}
                    for x in remote]
        legacy_path = data_dir / "global-index.sqlite3"
        if legacy_path.is_file():
            old = _global_db(data_dir)
            try:
                clauses, values = ["1=1"], []
                if q.strip():
                    clauses.append("instr(lower(text),lower(?))>0"); values.append(q.strip())
                if author.strip():
                    clauses.append("(author LIKE ? OR author_id=?)"); values.extend(["%" + author.strip() + "%", author.strip()])
                if chat.strip():
                    clauses.append("chat LIKE ?"); values.append("%" + chat.strip() + "%")
                where = " AND ".join(clauses)
                old_total = old.execute("SELECT COUNT(*) FROM global_messages WHERE " + where, values).fetchone()[0]
                old_rows = old.execute("SELECT owner_id,resource_id,message_id,author_id,author,date,text,chat,reply_to FROM global_messages WHERE " + where + " ORDER BY date DESC LIMIT ? OFFSET ?",
                                       [*values, min(1000, limit + offset), 0]).fetchall()
                messages.extend([dict(x) for x in old_rows])
                total += old_total
            finally:
                old.close()
        messages.sort(key=lambda x: str(x.get("date") or ""), reverse=True)
        return {"scope": "shared_all_archives", "total": total, "limit": limit,
                "offset": offset, "messages": messages[offset:offset + limit]}

    async def hybrid_reindex_resource(resource_id: str, user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_resources", params={
            "select": "*", "owner_id": f"eq.{owner}", "resource_id": f"eq.{resource_id}",
            "storage_backend": "eq.neon", "limit": "1",
        })
        if rows:
            hybrid.rest("DELETE", "orvyn_messages", params={"owner_id": f"eq.{owner}", "resource_id": f"eq.{resource_id}"})
            _supabase_resource_patch(owner, resource_id, {"status": "indexing", "message_count": 0,
                "processed_count": 0, "progress_phase": "En attente du worker", "error": None})
            return {"id": resource_id, "status": "indexing"}
        return await reindex_resource(resource_id, BackgroundTasks(), user_id)

    async def hybrid_delete_resource(resource_id: str, user_id: str = Depends(current_user)):
        owner = str(uuid.UUID(user_id))
        rows, _ = hybrid.rest("GET", "orvyn_resources", params={
            "select": "storage_path", "owner_id": f"eq.{owner}", "resource_id": f"eq.{resource_id}",
            "storage_backend": "eq.neon", "limit": "1",
        })
        if rows:
            hybrid.storage_delete_prefix(str(rows[0]["storage_path"]))
            hybrid.rest("DELETE", "orvyn_resources", params={"owner_id": f"eq.{owner}", "resource_id": f"eq.{resource_id}"})
            hybrid.rest("DELETE", "orvyn_uploads", params={"owner_id": f"eq.{owner}", "completed_resource_id": f"eq.{resource_id}"})
            return {"deleted": True}
        return await delete_resource(resource_id, user_id)

    router.add_api_route("", hybrid_upload, methods=["POST"], status_code=201)
    router.add_api_route("/uploads", hybrid_init_upload, methods=["POST"], status_code=201)
    router.add_api_route("/uploads", hybrid_list_uploads, methods=["GET"])
    router.add_api_route("/uploads/{upload_id}/chunks/{index}", hybrid_put_upload_chunk, methods=["PUT"])
    router.add_api_route("/uploads/{upload_id}/complete", hybrid_complete_upload, methods=["POST"])
    router.add_api_route("", hybrid_list_resources, methods=["GET"])
    router.add_api_route("/search/global", hybrid_search_global_messages, methods=["GET"])
    router.add_api_route("/{resource_id}/messages", hybrid_search_messages, methods=["GET"])
    router.add_api_route("/{resource_id}/reindex", hybrid_reindex_resource, methods=["POST"])
    router.add_api_route("/{resource_id}", hybrid_delete_resource, methods=["DELETE"])
    return router

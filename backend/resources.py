from __future__ import annotations

import json
import os
import shutil
import sqlite3
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, Field

router = APIRouter(prefix="/resources", tags=["resources"])
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
MAX_EXTRACTED_BYTES = 500 * 1024 * 1024
CHUNK_SIZE = 1024 * 1024
UPLOAD_PART_BYTES = 4 * 1024 * 1024


def _paths(data_dir: Path, user_id: str, resource_id: str) -> tuple[Path, Path]:
    try:
        uid = str(uuid.UUID(user_id))
        rid = str(uuid.UUID(resource_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="Identifiant de ressource invalide.") from None
    root = data_dir / "resources" / uid / rid
    return root, root / "original"


def _db(data_dir: Path, user_id: str) -> sqlite3.Connection:
    try:
        uid = str(uuid.UUID(user_id))
    except ValueError:
        raise HTTPException(status_code=401, detail="Identifiant utilisateur invalide.") from None
    root = data_dir / "resources" / uid
    root.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(root / "index.sqlite3")
    conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS resources (
        id TEXT PRIMARY KEY, filename TEXT NOT NULL, size_bytes INTEGER NOT NULL,
        message_count INTEGER NOT NULL DEFAULT 0, imported_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ready', error TEXT
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS messages (
        resource_id TEXT NOT NULL, message_id TEXT, author_id TEXT, author TEXT,
        date TEXT, text TEXT NOT NULL, chat TEXT, reply_to TEXT,
        FOREIGN KEY(resource_id) REFERENCES resources(id) ON DELETE CASCADE
    )""")
    columns = {row[1] for row in conn.execute('PRAGMA table_info(resources)').fetchall()}
    if 'error' not in columns:
        conn.execute('ALTER TABLE resources ADD COLUMN error TEXT')
    conn.execute("CREATE INDEX IF NOT EXISTS messages_resource_date ON messages(resource_id, date)")
    conn.execute("CREATE INDEX IF NOT EXISTS messages_resource_author ON messages(resource_id, author_id)")
    conn.commit()
    return conn


def _plain_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(str(part.get("text", "")) if isinstance(part, dict) else str(part) for part in value)
    return "" if value is None else str(value)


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



class UploadInit(BaseModel):
    filename: str = Field(min_length=1, max_length=180)
    size_bytes: int = Field(gt=0, le=MAX_UPLOAD_BYTES)
    last_modified: int = Field(ge=0, default=0)


def build_router(current_user, data_dir: Path) -> APIRouter:
    def _index_resource(user_id: str, resource_id: str, filename: str, size: int, root: Path, original: Path, suffix: str):
        json_path = original
        try:
            if suffix == ".zip":
                try:
                    with zipfile.ZipFile(original) as archive:
                        candidates = [i for i in archive.infolist() if not i.is_dir() and Path(i.filename).name.lower() == "result.json"]
                        if not candidates:
                            raise ValueError("Aucun result.json trouvé dans cette archive ZIP.")
                        selected = candidates[0]
                        if selected.file_size > MAX_EXTRACTED_BYTES:
                            raise ValueError("Le result.json extrait dépasse 500 Mo.")
                        json_path = root / "result.json"
                        with archive.open(selected) as src, json_path.open("wb") as dst:
                            shutil.copyfileobj(src, dst, CHUNK_SIZE)
                except zipfile.BadZipFile:
                    raise ValueError("Archive ZIP invalide.") from None
            payload = _load_json_file(json_path)
            conn = _db(data_dir, user_id)
            try:
                count = 0
                batch = []
                for row in _message_rows(payload, resource_id):
                    batch.append(row)
                    if len(batch) >= 1000:
                        conn.executemany("INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)", batch)
                        count += len(batch)
                        batch.clear()
                if batch:
                    conn.executemany("INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)", batch)
                    count += len(batch)
                conn.execute("UPDATE resources SET message_count=?, status='ready', error=NULL WHERE id=?", (count, resource_id))
                conn.commit()
            finally:
                conn.close()
            if json_path != original:
                json_path.unlink(missing_ok=True)
        except Exception as exc:
            conn = _db(data_dir, user_id)
            try:
                conn.execute("UPDATE resources SET status='failed', error=? WHERE id=?", (str(exc)[:500], resource_id))
                conn.commit()
            finally:
                conn.close()

    async def upload(
        background_tasks: BackgroundTasks,
        file: UploadFile = File(...),
        user_id: str = Depends(current_user),
    ):
        filename = Path(file.filename or "export.json").name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".zip"}:
            raise HTTPException(status_code=415, detail="Pour le moment, importe un export JSON ou un ZIP contenant result.json.")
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
            background_tasks.add_task(_index_resource, user_id, resource_id, filename, size, root, original, suffix)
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

    def _read_upload_meta(root: Path) -> dict[str, Any]:
        try:
            return json.loads((root / "upload.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raise HTTPException(status_code=404, detail="Envoi introuvable ou expiré.") from None

    async def init_upload(body: UploadInit, user_id: str = Depends(current_user)):
        filename = Path(body.filename).name[:180]
        suffix = Path(filename).suffix.lower()
        if suffix not in {".json", ".zip"}:
            raise HTTPException(status_code=415, detail="Importe un export JSON ou un ZIP contenant result.json.")
        user_root = data_dir / "resource_uploads" / str(uuid.UUID(user_id))
        user_root.mkdir(parents=True, exist_ok=True)
        # Reuse a still-valid upload for the same exact file, enabling resume after reload.
        for folder in user_root.iterdir():
            if not folder.is_dir():
                continue
            try:
                meta = _read_upload_meta(folder)
            except HTTPException:
                continue
            if (meta.get("filename"), meta.get("size_bytes"), meta.get("last_modified")) == (filename, body.size_bytes, body.last_modified):
                parts = sorted(int(p.stem) for p in (folder / "parts").glob("*.part") if p.stem.isdigit())
                return {"upload_id": folder.name, "chunk_size": UPLOAD_PART_BYTES, "uploaded_chunks": parts, "resumed": True}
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
            for folder in user_root.iterdir():
                if not folder.is_dir():
                    continue
                try:
                    meta = _read_upload_meta(folder)
                    parts = sorted(int(p.stem) for p in (folder / "parts").glob("*.part") if p.stem.isdigit())
                    result.append({"upload_id": folder.name, "filename": meta["filename"], "size_bytes": meta["size_bytes"],
                                   "last_modified": meta.get("last_modified", 0), "chunk_size": UPLOAD_PART_BYTES, "uploaded_chunks": parts})
                except (HTTPException, KeyError):
                    continue
        return {"uploads": result}

    async def put_upload_chunk(upload_id: str, index: int, request: Request, user_id: str = Depends(current_user)):
        root = _upload_root(user_id, upload_id)
        meta = _read_upload_meta(root)
        if index < 0:
            raise HTTPException(status_code=400, detail="Numéro de bloc invalide.")
        total_chunks = (int(meta["size_bytes"]) + UPLOAD_PART_BYTES - 1) // UPLOAD_PART_BYTES
        if index >= total_chunks:
            raise HTTPException(status_code=416, detail="Bloc hors limites.")
        expected = min(UPLOAD_PART_BYTES, int(meta["size_bytes"]) - index * UPLOAD_PART_BYTES)
        part_path = root / "parts" / f"{index}.part"
        temp_path = part_path.with_suffix(".tmp")
        written = 0
        try:
            with temp_path.open("wb") as target:
                async for data in request.stream():
                    written += len(data)
                    if written > expected:
                        raise HTTPException(status_code=413, detail="Bloc trop volumineux.")
                    target.write(data)
            if written != expected:
                raise HTTPException(status_code=400, detail="Bloc incomplet. Réessaie cet envoi.")
            os.replace(temp_path, part_path)
        except Exception:
            temp_path.unlink(missing_ok=True)
            raise
        return {"received": True, "index": index, "bytes": written}

    async def complete_upload(upload_id: str, background_tasks: BackgroundTasks, user_id: str = Depends(current_user)):
        root = _upload_root(user_id, upload_id)
        meta = _read_upload_meta(root)
        size = int(meta["size_bytes"])
        count = (size + UPLOAD_PART_BYTES - 1) // UPLOAD_PART_BYTES
        parts = root / "parts"
        missing = [i for i in range(count) if not (parts / f"{i}.part").exists()]
        if missing:
            raise HTTPException(status_code=409, detail={"message": "Certains blocs manquent.", "missing_chunks": missing[:100]})
        resource_id = str(uuid.uuid4())
        resource_root, original = _paths(data_dir, user_id, resource_id)
        resource_root.mkdir(parents=True, exist_ok=True)
        try:
            with original.open("wb") as target:
                for i in range(count):
                    part = parts / f"{i}.part"
                    with part.open("rb") as source:
                        shutil.copyfileobj(source, target, CHUNK_SIZE)
            if original.stat().st_size != size:
                raise ValueError("La taille reçue ne correspond pas au fichier envoyé.")
            conn = _db(data_dir, user_id)
            try:
                conn.execute("INSERT INTO resources(id,filename,size_bytes,message_count,imported_at,status,error) VALUES(?,?,?,?,?,?,NULL)",
                             (resource_id, meta["filename"], size, 0, datetime.now(timezone.utc).isoformat(), "indexing"))
                conn.commit()
            finally:
                conn.close()
            background_tasks.add_task(_index_resource, user_id, resource_id, meta["filename"], size, resource_root, original, Path(meta["filename"]).suffix.lower())
            shutil.rmtree(root, ignore_errors=True)
            return {"id": resource_id, "filename": meta["filename"], "size_bytes": size, "message_count": 0, "status": "indexing"}
        except Exception:
            shutil.rmtree(resource_root, ignore_errors=True)
            raise

    async def list_resources(user_id: str = Depends(current_user)):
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

    async def delete_resource(resource_id: str, user_id: str = Depends(current_user)):
        root, _ = _paths(data_dir, user_id, resource_id)
        conn = _db(data_dir, user_id)
        try:
            conn.execute("DELETE FROM messages WHERE resource_id=?", (resource_id,))
            conn.execute("DELETE FROM resources WHERE id=?", (resource_id,))
            conn.commit()
        finally:
            conn.close()
        shutil.rmtree(root, ignore_errors=True)
        return {"deleted": True}

    router.add_api_route("", upload, methods=["POST"], status_code=201)
    router.add_api_route("/uploads", init_upload, methods=["POST"], status_code=201)
    router.add_api_route("/uploads", list_uploads, methods=["GET"])
    router.add_api_route("/uploads/{upload_id}/chunks/{index}", put_upload_chunk, methods=["PUT"])
    router.add_api_route("/uploads/{upload_id}/complete", complete_upload, methods=["POST"])
    router.add_api_route("", list_resources, methods=["GET"])
    router.add_api_route("/{resource_id}/messages", search_messages, methods=["GET"])
    router.add_api_route("/{resource_id}", delete_resource, methods=["DELETE"])
    return router

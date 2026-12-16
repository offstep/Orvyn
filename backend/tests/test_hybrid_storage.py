import sqlite3
from unittest.mock import Mock
from uuid import uuid4

from backend import hybrid_storage
from backend.resources import _legacy_db_readonly


def test_legacy_index_reads_without_creating_or_mutating_railway_files(tmp_path):
    owner = str(uuid4())
    root = tmp_path / "resources" / owner
    root.mkdir(parents=True)
    database = root / "index.sqlite3"
    with sqlite3.connect(database) as conn:
        conn.execute("CREATE TABLE resources (id TEXT PRIMARY KEY, filename TEXT)")
        conn.execute("INSERT INTO resources VALUES ('resource-1', 'archive.zip')")
        conn.commit()

    before = {path.name for path in root.iterdir()}
    conn = _legacy_db_readonly(tmp_path, owner)
    try:
        assert conn.execute("SELECT filename FROM resources WHERE id='resource-1'").fetchone()[0] == "archive.zip"
        assert conn.execute("PRAGMA query_only").fetchone()[0] == 1
        try:
            conn.execute("INSERT INTO resources VALUES ('resource-2', 'other.zip')")
        except sqlite3.OperationalError:
            pass
        else:
            raise AssertionError("read-only legacy connection accepted a write")
    finally:
        conn.close()

    assert {path.name for path in root.iterdir()} == before


def test_neon_storage_list_exposes_s3_object_size(monkeypatch):
    paginator = Mock()
    paginator.paginate.return_value = [{"Contents": [{"Key": "uploads/a/parts/0.part", "Size": 8192}]}]
    client = Mock()
    client.get_paginator.return_value = paginator
    monkeypatch.setattr(hybrid_storage, "_s3_config", lambda: ("https://storage.example", "eu-central-1", "bucket", "key", "secret"))
    monkeypatch.setattr(hybrid_storage, "_s3_client", lambda: client)

    objects = hybrid_storage.storage_list("uploads/a/parts")

    assert objects == [{"name": "uploads/a/parts/0.part", "size": 8192, "last_modified": None, "etag": None}]


def test_delete_prefix_refuses_empty_prefix(monkeypatch):
    monkeypatch.setattr(hybrid_storage, "_s3_config", lambda: ("https://storage.example", "eu-central-1", "bucket", "key", "secret"))
    monkeypatch.setattr(hybrid_storage, "_s3_client", lambda: Mock())

    try:
        hybrid_storage.storage_delete_prefix("/")
    except ValueError as error:
        assert "empty" in str(error)
    else:
        raise AssertionError("empty prefix deletion was not refused")


def test_delete_prefix_surfaces_partial_s3_failures(monkeypatch):
    paginator = Mock()
    paginator.paginate.return_value = [{"Contents": [{"Key": "resources/a/part.zip"}]}]
    client = Mock()
    client.get_paginator.return_value = paginator
    client.delete_objects.return_value = {"Errors": [{"Key": "resources/a/part.zip", "Code": "AccessDenied"}]}
    monkeypatch.setattr(hybrid_storage, "_s3_config", lambda: ("https://storage.example", "eu-central-1", "bucket", "key", "secret"))
    monkeypatch.setattr(hybrid_storage, "_s3_client", lambda: client)

    try:
        hybrid_storage.storage_delete_prefix("resources/a")
    except RuntimeError as error:
        assert "could not delete" in str(error)
    else:
        raise AssertionError("partial object deletion failure was ignored")

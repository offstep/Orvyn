"""Server-only Supabase metadata and Neon S3 archive storage helpers for ORVYN."""
from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

import boto3
import httpx
import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from botocore.config import Config

TIMEOUT = httpx.Timeout(120.0, connect=20.0)


def _database_url() -> str:
    value = os.environ.get("DATABASE_URL", "").strip()
    if not value:
        raise RuntimeError("Neon DATABASE_URL is not configured.")
    return value


def _identifier(name: str) -> sql.Identifier:
    if not name or not name.replace("_", "").isalnum():
        raise ValueError("Invalid SQL identifier.")
    return sql.Identifier(name)


def _filters(params: dict[str, Any] | None):
    clauses = []
    values: list[Any] = []
    reserved = {"select", "order", "limit", "offset"}
    for key, raw in (params or {}).items():
        if key in reserved:
            continue
        column = _identifier(key)
        value = str(raw)
        if value == "is.null":
            clauses.append(sql.SQL("{} IS NULL").format(column))
        elif value.startswith("eq."):
            clauses.append(sql.SQL("{} = %s").format(column)); values.append(value[3:])
        elif value.startswith("neq."):
            clauses.append(sql.SQL("{} <> %s").format(column)); values.append(value[4:])
        elif value.startswith("gte."):
            clauses.append(sql.SQL("{} >= %s").format(column)); values.append(value[4:])
        elif value.startswith("lte."):
            clauses.append(sql.SQL("{} <= %s").format(column)); values.append(value[4:])
        elif value.startswith("gt."):
            clauses.append(sql.SQL("{} > %s").format(column)); values.append(value[3:])
        elif value.startswith("lt."):
            clauses.append(sql.SQL("{} < %s").format(column)); values.append(value[3:])
        elif value.startswith("ilike."):
            clauses.append(sql.SQL("{} ILIKE %s").format(column))
            values.append(value[6:].replace("*", "%"))
        elif value.startswith("in.(") and value.endswith(")"):
            items = [item.strip().strip('"') for item in value[4:-1].split(",") if item.strip()]
            if not items:
                clauses.append(sql.SQL("FALSE"))
            else:
                clauses.append(sql.SQL("{} = ANY(%s)").format(column)); values.append(items)
        else:
            raise ValueError(f"Unsupported filter for {key}.")
    where = sql.SQL(" AND ").join(clauses) if clauses else sql.SQL("TRUE")
    return where, values


def rest(method: str, table: str, *, params: dict[str, Any] | None = None,
         json: Any = None, prefer: str | None = None) -> tuple[Any, httpx.Headers]:
    """PostgREST-compatible adapter backed directly by Neon PostgreSQL."""
    table_id = _identifier(table)
    where, values = _filters(params)
    headers = httpx.Headers()
    with psycopg.connect(_database_url(), row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            if method == "GET":
                selected = (params or {}).get("select", "*")
                columns = [part.strip() for part in selected.split(",")]
                projection = sql.SQL(", ").join(
                    sql.SQL("*") if col == "*" else _identifier(col) for col in columns
                )
                count = None
                if prefer and "count=exact" in prefer:
                    cur.execute(sql.SQL("SELECT count(*) AS n FROM {} WHERE {}").format(table_id, where), values)
                    count = int(cur.fetchone()["n"])
                query = sql.SQL("SELECT {} FROM {} WHERE {}").format(projection, table_id, where)
                order = (params or {}).get("order")
                if order:
                    order_parts = []
                    for item in order.split(","):
                        bits = item.strip().split(".")
                        order_parts.append(sql.SQL("{} {}").format(
                            _identifier(bits[0]), sql.SQL("DESC" if len(bits) > 1 and bits[1].lower() == "desc" else "ASC")
                        ))
                    query += sql.SQL(" ORDER BY ") + sql.SQL(", ").join(order_parts)
                if (params or {}).get("limit") is not None:
                    query += sql.SQL(" LIMIT %s"); values.append(int(params["limit"]))
                if (params or {}).get("offset") is not None:
                    query += sql.SQL(" OFFSET %s"); values.append(int(params["offset"]))
                cur.execute(query, values)
                rows = cur.fetchall()
                if count is not None:
                    headers["content-range"] = f"0-{max(count - 1, 0)}/{count}"
                return rows, headers

            if method == "POST":
                records = json if isinstance(json, list) else [json]
                if not records:
                    return None, headers
                columns = list(records[0].keys())
                col_sql = sql.SQL(", ").join(_identifier(col) for col in columns)
                placeholders = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
                query = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(table_id, col_sql, placeholders)
                if prefer and "resolution=merge-duplicates" in prefer:
                    conflict = "resource_id" if table == "orvyn_resources" else "upload_id"
                    updates = [col for col in columns if col != conflict]
                    if updates:
                        query += sql.SQL(" ON CONFLICT ({}) DO UPDATE SET ").format(_identifier(conflict))
                        query += sql.SQL(", ").join(
                            sql.SQL("{} = EXCLUDED.{}").format(_identifier(col), _identifier(col)) for col in updates
                        )
                    else:
                        query += sql.SQL(" ON CONFLICT ({}) DO NOTHING").format(_identifier(conflict))
                for record in records:
                    cur.execute(query, [record.get(col) for col in columns])
                return None, headers

            if method == "PATCH":
                updates = json or {}
                if not updates:
                    return None, headers
                assignments = sql.SQL(", ").join(
                    sql.SQL("{} = %s").format(_identifier(col)) for col in updates
                )
                cur.execute(
                    sql.SQL("UPDATE {} SET {} WHERE {}").format(table_id, assignments, where),
                    list(updates.values()) + values
                )
                return None, headers

            if method == "DELETE":
                cur.execute(sql.SQL("DELETE FROM {} WHERE {}").format(table_id, where), values)
                return None, headers

            raise ValueError(f"Unsupported database method: {method}")


def _s3_config() -> tuple[str, str, str, str, str]:
    endpoint = os.environ.get("NEON_S3_ENDPOINT", "").strip().rstrip("/")
    region = os.environ.get("NEON_S3_REGION", "").strip()
    bucket = os.environ.get("NEON_S3_BUCKET", "").strip()
    access_key = os.environ.get("NEON_S3_ACCESS_KEY_ID", "").strip()
    secret_key = os.environ.get("NEON_S3_SECRET_ACCESS_KEY", "").strip()
    if not all((endpoint, region, bucket, access_key, secret_key)):
        raise RuntimeError("Neon Object Storage is not configured.")
    return endpoint, region, bucket, access_key, secret_key


@lru_cache(maxsize=1)
def _s3_client():
    endpoint, region, _bucket, access_key, secret_key = _s3_config()
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name=region,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=20,
            read_timeout=120,
            retries={"max_attempts": 4, "mode": "standard"},
            # Neon is S3-compatible, not AWS S3. Avoid optional SDK checksum
            # headers that some compatible endpoints do not implement.
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


def storage_upload(path: str, data: bytes, content_type: str = "application/octet-stream") -> None:
    """Store one immutable upload part in Neon Object Storage."""
    _endpoint, _region, bucket, _access, _secret = _s3_config()
    _s3_client().put_object(
        Bucket=bucket,
        Key=path.lstrip("/"),
        Body=data,
        ContentType=content_type,
        CacheControl="no-store",
    )


def storage_download(path: str) -> bytes:
    _endpoint, _region, bucket, _access, _secret = _s3_config()
    response = _s3_client().get_object(Bucket=bucket, Key=path.lstrip("/"))
    return response["Body"].read()


def storage_list(prefix: str) -> list[dict[str, Any]]:
    """Return objects with full keys; callers can safely extract the final path segment."""
    _endpoint, _region, bucket, _access, _secret = _s3_config()
    paginator = _s3_client().get_paginator("list_objects_v2")
    result: list[dict[str, Any]] = []
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix.lstrip("/")):
        for item in page.get("Contents", []):
            result.append({
                "name": item["Key"],
                "size": item.get("Size"),
                "last_modified": item.get("LastModified"),
                "etag": item.get("ETag"),
            })
    return result


def _delete_objects_batch(client: Any, bucket: str, objects: list[dict[str, str]]) -> None:
    if not objects:
        return
    result = client.delete_objects(Bucket=bucket, Delete={"Objects": objects, "Quiet": True})
    errors = result.get("Errors", [])
    if errors:
        raise RuntimeError(f"Neon Object Storage could not delete {len(errors)} object(s): {errors[:3]}")


def storage_delete_prefix(prefix: str) -> None:
    """Delete every object under a non-empty prefix, checking partial S3 failures."""
    _endpoint, _region, bucket, _access, _secret = _s3_config()
    client = _s3_client()
    normalized = prefix.lstrip("/")
    if not normalized:
        raise ValueError("Refusing to delete an empty Neon Object Storage prefix.")
    if not normalized.endswith("/"):
        normalized += "/"
    paginator = client.get_paginator("list_objects_v2")
    batch: list[dict[str, str]] = []
    for page in paginator.paginate(Bucket=bucket, Prefix=normalized):
        for item in page.get("Contents", []):
            batch.append({"Key": item["Key"]})
            if len(batch) == 1000:
                _delete_objects_batch(client, bucket, batch)
                batch = []
    _delete_objects_batch(client, bucket, batch)

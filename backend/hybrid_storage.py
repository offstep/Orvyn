"""Server-only Supabase metadata and Neon S3 archive storage helpers for ORVYN."""
from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

import boto3
import httpx
from botocore.config import Config

TIMEOUT = httpx.Timeout(120.0, connect=20.0)


def _supabase_config() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise RuntimeError("Supabase metadata database is not configured.")
    return url, key


def _headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    _, key = _supabase_config()
    result = {"apikey": key, "Authorization": f"Bearer {key}"}
    if extra:
        result.update(extra)
    return result


def rest(method: str, table: str, *, params: dict[str, Any] | None = None,
         json: Any = None, prefer: str | None = None) -> tuple[Any, httpx.Headers]:
    """Keep metadata and searchable message rows in the existing Supabase Postgres."""
    url, _ = _supabase_config()
    headers = _headers({"Content-Type": "application/json"})
    if prefer:
        headers["Prefer"] = prefer
    response = httpx.request(method, f"{url}/rest/v1/{table}", params=params,
                             json=json, headers=headers, timeout=TIMEOUT)
    if response.is_error:
        raise RuntimeError(f"Supabase database request failed ({response.status_code}): {response.text[:500]}")
    if not response.content:
        return None, response.headers
    return response.json(), response.headers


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

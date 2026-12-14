"""Server-only Supabase REST and Storage helpers for ORVYN's hybrid archive store."""
from __future__ import annotations

import os
from typing import Any
from urllib.parse import quote

import httpx

BUCKET = "orvyn-archives"
TIMEOUT = httpx.Timeout(120.0, connect=20.0)


def _config() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise RuntimeError("Supabase hybrid storage is not configured.")
    return url, key


def _headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    _, key = _config()
    result = {"apikey": key, "Authorization": f"Bearer {key}"}
    if extra:
        result.update(extra)
    return result


def rest(method: str, table: str, *, params: dict[str, Any] | None = None,
         json: Any = None, prefer: str | None = None) -> tuple[Any, httpx.Headers]:
    url, _ = _config()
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


def storage_upload(path: str, data: bytes, content_type: str = "application/zip") -> None:
    url, _ = _config()
    safe_path = quote(path, safe="/")
    headers = _headers({"Content-Type": content_type, "x-upsert": "true", "cache-control": "3600"})
    response = httpx.post(f"{url}/storage/v1/object/{BUCKET}/{safe_path}",
                          content=data, headers=headers, timeout=TIMEOUT)
    if response.is_error:
        raise RuntimeError(f"Supabase Storage upload failed ({response.status_code}): {response.text[:500]}")


def storage_download(path: str) -> bytes:
    url, _ = _config()
    safe_path = quote(path, safe="/")
    response = httpx.get(f"{url}/storage/v1/object/{BUCKET}/{safe_path}",
                         headers=_headers(), timeout=TIMEOUT)
    if response.is_error:
        raise RuntimeError(f"Supabase Storage download failed ({response.status_code}): {response.text[:500]}")
    return response.content


def storage_list(prefix: str) -> list[dict[str, Any]]:
    url, _ = _config()
    headers = _headers({"Content-Type": "application/json"})
    result: list[dict[str, Any]] = []
    offset = 0
    while True:
        response = httpx.post(
            f"{url}/storage/v1/object/list/{BUCKET}",
            json={"prefix": prefix, "limit": 1000, "offset": offset,
                  "sortBy": {"column": "name", "order": "asc"}},
            headers=headers, timeout=TIMEOUT,
        )
        if response.is_error:
            raise RuntimeError(f"Supabase Storage listing failed ({response.status_code}): {response.text[:500]}")
        page = response.json()
        if not isinstance(page, list) or not page:
            break
        result.extend(page)
        if len(page) < 1000:
            break
        offset += len(page)
    return result


def storage_delete_prefix(prefix: str) -> None:
    objects = storage_list(prefix.rstrip("/") + "/parts")
    names = [f"{prefix.rstrip('/')}/parts/{item['name']}" if item.get("name") else prefix
             for item in objects]
    if not names:
        return
    url, _ = _config()
    response = httpx.request(
        "DELETE", f"{url}/storage/v1/object/{BUCKET}",
        json={"prefixes": names}, headers=_headers({"Content-Type": "application/json"}),
        timeout=TIMEOUT,
    )
    if response.is_error:
        raise RuntimeError(f"Supabase Storage deletion failed ({response.status_code}): {response.text[:500]}")

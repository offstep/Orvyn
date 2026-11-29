import os
from types import SimpleNamespace
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

# Configure required settings before importing the API module.
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SESSION_ENCRYPTION_KEY", Fernet.generate_key().decode())
os.environ.setdefault("DATA_DIR", "/tmp/orvyn-test-sessions")
os.environ.setdefault("TELEGRAM_API_ID", "0")
os.environ.setdefault("TELEGRAM_API_HASH", "")

from backend import main as api  # noqa: E402


def test_session_path_accepts_only_uuid_user_ids():
    user_id = str(uuid4())
    assert api.session_path(user_id).name == f"{user_id}.enc"
    with pytest.raises(api.HTTPException) as error:
        api.session_path("../../outside")
    assert error.value.status_code == 401


def test_telegram_session_is_encrypted_and_round_trips(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DATA_DIR", tmp_path)
    user_id = str(uuid4())

    api.save_session(user_id, "telegram-session-secret")
    target = api.session_path(user_id)

    assert target.exists()
    assert b"telegram-session-secret" not in target.read_bytes()
    assert api.load_session(user_id) == "telegram-session-secret"
    assert target.stat().st_mode & 0o777 == 0o600


def test_missing_or_invalid_session_is_not_exposed(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DATA_DIR", tmp_path)
    with pytest.raises(api.HTTPException) as error:
        api.load_session(str(uuid4()))
    assert error.value.status_code == 404


def test_expired_pending_challenge_is_removed():
    user_id = str(uuid4())
    api.pending[user_id] = {"expires_at": 0}
    with pytest.raises(api.HTTPException) as error:
        api.get_pending(user_id)
    assert error.value.status_code == 410
    assert user_id not in api.pending


def test_code_delivery_metadata_contains_no_secret_values():
    sent = SimpleNamespace(
        type=SimpleNamespace(length=5).__class__.__name__,
        next_type=None,
    )
    # Use a Telegram-like type object without importing internal constructors.
    sent.type = type("SentCodeTypeSms", (), {"length": 5})()
    metadata = api.sent_code_metadata(sent)

    assert metadata["delivery_channel"] == "sms"
    assert metadata["code_length"] == 5
    assert "phone" not in metadata
    assert "phone_code_hash" not in metadata
    assert "code" not in metadata


def test_api_security_headers_and_auth_rate_limit():
    api._rate_buckets.clear()
    client = TestClient(api.app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "DENY"
    assert health.headers["Referrer-Policy"] == "no-referrer"

    for _ in range(5):
        response = client.post(
            "/telegram/auth/start",
            json={"phone": "+22901020304"},
        )
        assert response.status_code == 401
        assert response.headers["Cache-Control"] == "no-store"

    limited = client.post(
        "/telegram/auth/start",
        json={"phone": "+22901020304"},
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers


def test_public_research_bundle_keeps_authored_and_mentions_separate(monkeypatch):
    import asyncio

    async def fake_profile(username, user_id):
        return {"username": username, "observed_at": "2026-11-29T12:00:00Z"}

    async def fake_authored(username, user_id):
        return {
            "posts": [{"id": "public:1", "url": "https://t.me/public/1", "at": "2026-11-28T10:00:00Z", "excerpt": "authored"}],
            "pages_scanned": 75,
            "search_terms": [username],
        }

    async def fake_mentions(username, offset_rate, user_id):
        return {
            "posts": [
                {"id": "public:1", "url": "https://t.me/public/1", "at": "2026-11-28T10:00:00Z", "excerpt": "authored"},
                {"id": "public:2", "url": "https://t.me/public/2", "at": "2026-11-28T11:00:00Z", "excerpt": "third-party mention"},
            ],
            "pages_scanned": 10,
            "has_more": True,
            "next_offset_rate": 100,
        }

    monkeypatch.setattr(api, "telegram_public_account", fake_profile)
    monkeypatch.setattr(api, "telegram_public_authored", fake_authored)
    monkeypatch.setattr(api, "telegram_public_mentions", fake_mentions)

    result = asyncio.run(api.telegram_public_research("example", "user-id"))

    assert len(result["authored_publications"]) == 1
    assert len(result["public_mentions"]) == 2
    assert result["collection"]["counts"]["overlap"] == 1
    assert result["public_mentions"][0]["also_found_as_authored"] is True
    assert result["public_mentions"][1]["also_found_as_authored"] is False
    assert result["collection"]["coverage"]["authored_search"] == "capped"
    assert result["collection"]["coverage"]["mention_search"] == "capped"
    assert result["collection"]["coverage"]["complete_history_claimed"] is False
    assert result["collection"]["next_mentions_cursor"] == 100


def test_public_message_author_attribution_never_guesses_unknown_sender():
    target = SimpleNamespace(user_id=123)
    other = SimpleNamespace(user_id=456)
    channel = SimpleNamespace(channel_id=789)
    unknown = SimpleNamespace()

    assert api.public_message_author_attribution(SimpleNamespace(from_id=target), 123) == "target"
    assert api.public_message_author_attribution(SimpleNamespace(from_id=other), 123) == "other"
    assert api.public_message_author_attribution(SimpleNamespace(from_id=channel), 123) == "other"
    assert api.public_message_author_attribution(SimpleNamespace(from_id=unknown), 123) == "unknown"


def test_external_index_normalizer_rejects_non_http_urls():
    assert api._external_index_item("test", {"url": "javascript:alert(1)"}) is None
    assert api._external_index_item("test", {"url": "https://example.org/page"})["identity_match"] == "unverified"


def test_public_index_aggregates_providers_without_claiming_identity(monkeypatch):
    import asyncio

    async def brave(username):
        return {"provider": "Brave Search", "status": "ok", "results": [
            api._external_index_item("Brave Search", {"title": "Telegram page", "url": "https://t.me/example/1"})
        ]}

    async def gdelt(username):
        return {"provider": "GDELT News", "status": "ok", "results": [
            api._external_index_item("GDELT News", {"title": "News mention", "url": "https://news.example/story"})
        ]}

    async def wikimedia(username):
        return {"provider": "Wikimedia", "status": "ok", "results": [
            api._external_index_item("Wikimedia", {"title": "Duplicate URL", "url": "https://news.example/story"})
        ]}

    monkeypatch.setattr(api, "_brave_public_index", brave)
    monkeypatch.setattr(api, "_gdelt_public_index", gdelt)
    monkeypatch.setattr(api, "_wikimedia_public_index", wikimedia)

    result = asyncio.run(api.telegram_public_index("example", "user-id"))

    assert result["count"] == 2
    assert len(result["providers"]) == 3
    assert all(item["identity_match"] == "unverified" for item in result["results"])
    assert "ne prouvent pas" in result["interpretation"]

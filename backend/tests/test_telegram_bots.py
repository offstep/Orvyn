import os
from uuid import uuid4

from cryptography.fernet import Fernet
from fastapi import FastAPI
from fastapi.testclient import TestClient

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SESSION_ENCRYPTION_KEY", Fernet.generate_key().decode())

from backend.telegram_bots import build_router


def test_bot_status_is_user_scoped_and_reports_disconnected(tmp_path):
    user_id = str(uuid4())
    app = FastAPI()
    app.include_router(build_router(lambda: user_id, Fernet(os.environ["SESSION_ENCRYPTION_KEY"].encode()), tmp_path))
    response = TestClient(app).get("/telegram/bot/status")
    assert response.status_code == 200
    assert response.json() == {"connected": False, "bot": None}


def test_bot_disconnect_is_idempotent(tmp_path):
    user_id = str(uuid4())
    app = FastAPI()
    app.include_router(build_router(lambda: user_id, Fernet(os.environ["SESSION_ENCRYPTION_KEY"].encode()), tmp_path))
    response = TestClient(app).delete("/telegram/bot/disconnect")
    assert response.status_code == 200
    assert response.json() == {"connected": False}


def test_bot_routes_require_authenticated_user(tmp_path):
    app = FastAPI()
    app.include_router(build_router(lambda: (_ for _ in ()).throw(Exception("no user")), Fernet(os.environ["SESSION_ENCRYPTION_KEY"].encode()), tmp_path))
    response = TestClient(app).get("/telegram/bot/status")
    assert response.status_code == 500

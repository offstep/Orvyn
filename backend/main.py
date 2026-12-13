import asyncio
import contextlib
from collections import defaultdict, deque
import hashlib
import hmac
import base64
import logging
import io
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any

import jwt
import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from telethon import TelegramClient, functions, types
from telethon.errors import (
    FloodWaitError,
    PasswordHashInvalidError,
    PhoneCodeExpiredError,
    PhoneCodeInvalidError,
    SessionPasswordNeededError,
)
from telethon.sessions import StringSession
from telethon.tl.types import User
from telethon.tl.functions.users import GetFullUserRequest
import qrcode
from urllib.parse import quote, urlparse

try:
    from .mcp_server import mcp as orvyn_mcp
except ImportError:  # Running as `uvicorn main:app` from the backend directory.
    from mcp_server import mcp as orvyn_mcp

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
API_ID = int(os.environ.get("TELEGRAM_API_ID", "0"))
API_HASH = os.environ.get("TELEGRAM_API_HASH", "")
BRAVE_SEARCH_API_KEY = os.environ.get("BRAVE_SEARCH_API_KEY", "").strip()
ENCRYPTION_KEY = os.environ["SESSION_ENCRYPTION_KEY"].encode()
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data/sessions"))
logger = logging.getLogger("orvyn.telegram")
DATA_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_ORIGINS = [
    x.strip()
    for x in os.environ.get("ALLOWED_ORIGINS", "https://offstep.github.io").split(",")
    if x.strip()
]
JWT_ISSUER = f"{SUPABASE_URL}/auth/v1"
JWKS_URL = f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"

fernet = Fernet(ENCRYPTION_KEY)
mcp_http_app = orvyn_mcp.streamable_http_app()


@contextlib.asynccontextmanager
async def app_lifespan(_app):
    async with orvyn_mcp.session_manager.run():
        # Resume imports interrupted by a Railway restart. Recovery only queues
        # work in background threads; the API remains available while they run.
        try:
            from .resources import recover_pending_resources
        except ImportError:
            from resources import recover_pending_resources
        recovery = asyncio.create_task(recover_pending_resources())
        try:
            yield
        finally:
            recovery.cancel()


app = FastAPI(title="ORVYN Telegram API", version="0.1.0", lifespan=app_lifespan)

# Lightweight per-user API throttling. Keys are HMAC digests only: no raw IP,
# bearer token, phone number, or session material is retained or logged.
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
_rate_limits = {
    "/telegram/auth/start": (5, 900),
    "/telegram/auth/resend": (3, 900),
    "/telegram/auth/code": (10, 900),
    "/telegram/auth/password": (5, 900),
    "/telegram/auth/qr/start": (5, 900),
    "/telegram/auth/qr/refresh": (5, 900),
    "/telegram/public-authored/": (30, 60),
    "/telegram/public-mentions/": (30, 60),
    "/telegram/public-accounts/": (30, 60),
    "/telegram/public-research/": (10, 60),
    "/telegram/public-index/": (8, 60),
    "/telegram/groups": (20, 60),
    "/telegram/groups/": (30, 60),
    "/telegram/bot/": (20, 60),
    "/mcp/": (120, 60),
    "/oauth/": (20, 60),
}

def _rate_bucket_key(request: Request, route_key: str) -> str:
    authorization = request.headers.get("authorization", "")
    api_key = request.headers.get("x-api-key", "")
    identity = (
        authorization if authorization.startswith("Bearer ")
        else api_key if api_key
        else (request.client.host if request.client else "unknown")
    )
    digest = hmac.new(ENCRYPTION_KEY, identity.encode("utf-8"), hashlib.sha256).hexdigest()
    return route_key + ":" + digest

@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next):
    path = request.url.path
    # Starlette's mounted MCP app otherwise redirects /mcp to /mcp/.
    # Normalize in-place so MCP clients that omit the final slash still work.
    if path == "/mcp":
        request.scope["path"] = "/mcp/"
        request.scope["raw_path"] = b"/mcp/"
        path = "/mcp/"
    if path.startswith("/mcp/"):
        expected_token = os.environ.get("ORVYN_MCP_TOKEN", "").strip()
        authorization = request.headers.get("authorization", "")
        bearer = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
        api_key = request.headers.get("x-api-key", "").strip()
        supplied_token = bearer or api_key
        static_ok = bool(expected_token and supplied_token and hmac.compare_digest(supplied_token, expected_token))
        try:
            from .oauth import verify_access_token
        except ImportError:
            from oauth import verify_access_token
        oauth_ok = bool(bearer and verify_access_token(bearer))
        if not static_ok and not oauth_ok:
            if not expected_token and not os.environ.get("ORVYN_OAUTH_SIGNING_SECRET"):
                return JSONResponse(status_code=503, content={"detail": "ORVYN MCP authentication is not configured."})
            return JSONResponse(status_code=401, content={"detail": "MCP authentication required."})
    limit = next(
        ((maximum, window, route_key) for route_key, (maximum, window) in _rate_limits.items()
         if path == route_key or (route_key.endswith("/") and path.startswith(route_key))),
        None,
    )
    if limit:
        maximum, window, route_key = limit
        now = time.monotonic()
        key = _rate_bucket_key(request, route_key)
        bucket = _rate_buckets[key]
        while bucket and now - bucket[0] >= window:
            bucket.popleft()
        if len(bucket) >= maximum:
            retry_after = max(1, int(window - (now - bucket[0])))
            response = JSONResponse(
                status_code=429,
                content={"detail": "Trop de requêtes. Réessayez après le délai indiqué."},
                headers={"Retry-After": str(retry_after)},
            )
        else:
            bucket.append(now)
            response = await call_next(request)
    else:
        response = await call_next(request)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if path.startswith("/telegram/auth/") or path.startswith("/telegram/bot/"):
        response.headers["Cache-Control"] = "no-store"
    return response
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

# Pending OTP challenges are deliberately short-lived and memory-only.
pending: dict[str, dict[str, Any]] = {}
pending_locks: dict[str, asyncio.Lock] = {}
jwks_client = jwt.PyJWKClient(JWKS_URL, cache_keys=True)


class PhoneRequest(BaseModel):
    phone: str = Field(min_length=5, max_length=32)


class CodeRequest(BaseModel):
    code: str = Field(min_length=3, max_length=12)


class PasswordRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


def require_telegram_config() -> None:
    if API_ID <= 0 or not API_HASH:
        raise HTTPException(status_code=503, detail="Les identifiants API Telegram ne sont pas encore configurés sur le serveur.")


def current_user(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentification requise.")
    token = authorization[7:].strip()
    try:
        signing_key = jwks_client.get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            signing_key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=JWT_ISSUER,
            options={"require": ["exp", "sub", "iss", "aud"]},
        )
        user_id = claims.get("sub")
        if not user_id:
            raise ValueError("missing subject")
        return str(user_id)
    except Exception:
        raise HTTPException(status_code=401, detail="Session Supabase invalide.") from None


def session_path(user_id: str) -> Path:
    # Supabase sub is a UUID; never use user input as a filesystem path.
    try:
        safe_user_id = str(uuid.UUID(user_id))
    except (ValueError, AttributeError):
        raise HTTPException(status_code=401, detail="Identifiant utilisateur invalide.") from None
    return DATA_DIR / f"{safe_user_id}.enc"


def save_session(user_id: str, session_string: str) -> None:
    target = session_path(user_id)
    encrypted = fernet.encrypt(session_string.encode())
    temp = target.with_suffix(".tmp")
    temp.write_bytes(encrypted)
    os.chmod(temp, 0o600)
    temp.replace(target)


def load_session(user_id: str) -> str:
    try:
        return fernet.decrypt(session_path(user_id).read_bytes()).decode()
    except (FileNotFoundError, InvalidToken):
        raise HTTPException(status_code=404, detail="Aucun compte Telegram connecté.") from None

async def authorized_client(user_id: str) -> TelegramClient:
    """Open the current user's encrypted Telegram session without exposing its contents."""
    require_telegram_config()
    session_string = load_session(user_id)
    client = TelegramClient(StringSession(session_string), API_ID, API_HASH)
    try:
        await client.connect()
        if not await client.is_user_authorized():
            await client.disconnect()
            raise HTTPException(status_code=401, detail="La session Telegram a expiré. Reconnectez votre compte.")
        return client
    except HTTPException:
        raise
    except FloodWaitError as exc:
        try:
            await client.disconnect()
        except Exception:
            pass
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    except Exception as exc:
        try:
            await client.disconnect()
        except Exception:
            pass
        if type(exc).__name__ in {"AuthKeyUnregisteredError", "AuthKeyDuplicatedError", "SessionRevokedError", "UserDeactivatedError", "UserDeactivatedBanError"}:
            remove_session(user_id)
            raise HTTPException(status_code=401, detail="La session Telegram a été révoquée ou désactivée. Reconnectez votre compte.") from None
        logger.warning("Telegram session connection failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Impossible de joindre Telegram avec cette session. Réessaie dans un instant.") from None


def remove_session(user_id: str) -> None:
    session_path(user_id).unlink(missing_ok=True)


def get_pending(user_id: str) -> dict[str, Any]:
    item = pending.get(user_id)
    if not item or item["expires_at"] < time.time():
        pending.pop(user_id, None)
        raise HTTPException(status_code=410, detail="Demande de connexion expirée. Recommence la connexion.")
    return item


def qr_image_data(url: str) -> str:
    image = qrcode.make(url)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


async def watch_qr_login(user_id: str, item: dict[str, Any]) -> None:
    try:
        await item["qr"].wait(timeout=35)
        save_session(user_id, item["client"].session.save())
        item["qr_status"] = "connected"
        await item["client"].disconnect()
    except SessionPasswordNeededError:
        item["qr_status"] = "password_required"
    except asyncio.TimeoutError:
        item["qr_status"] = "expired"
    except Exception as exc:
        logger.warning("Telegram QR login failed (%s)", type(exc).__name__)
        item["qr_status"] = "failed"


def sent_code_metadata(sent: Any) -> dict[str, Any]:
    channel_map = {
        "SentCodeTypeApp": "telegram_app",
        "SentCodeTypeSms": "sms",
        "SentCodeTypeCall": "phone_call",
        "SentCodeTypeFlashCall": "flash_call",
        "SentCodeTypeMissedCall": "missed_call",
        "SentCodeTypeFragmentSms": "fragment_sms",
        "SentCodeTypeFirebaseSms": "firebase_sms",
        "SentCodeTypeSmsWord": "sms_word",
        "SentCodeTypeSmsPhrase": "sms_phrase",
    }
    type_name = type(sent.type).__name__
    next_type = getattr(sent, "next_type", None)
    next_type_name = type(next_type).__name__ if next_type is not None else None
    return {
        "delivery_channel": channel_map.get(type_name, "unknown"),
        "delivery_type": type_name,
        "next_delivery_channel": channel_map.get(next_type_name, "unknown") if next_type_name else None,
        "next_delivery_type": next_type_name,
        "delivery_timeout_seconds": getattr(sent, "timeout", None),
        "code_length": getattr(sent.type, "length", None),
    }


@app.get("/health")
async def health():
    return {"ok": True, "service": "orvyn-telegram-api"}


@app.post("/telegram/auth/start")
async def auth_start(body: PhoneRequest, user_id: str = Depends(current_user)):
    require_telegram_config()
    phone = body.phone.strip()
    if not re.fullmatch(r"\+?[0-9][0-9 ()-]{4,30}", phone):
        raise HTTPException(status_code=422, detail="Numéro de téléphone invalide.")
    lock = pending_locks.setdefault(user_id, asyncio.Lock())
    async with lock:
        old = pending.pop(user_id, None)
        if old:
            try:
                await old["client"].disconnect()
            except Exception:
                pass
        client = TelegramClient(StringSession(), API_ID, API_HASH)
        try:
            await client.connect()
            sent = await client.send_code_request(phone)
        except FloodWaitError as exc:
            await client.disconnect()
            raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
        except Exception:
            await client.disconnect()
            raise HTTPException(status_code=502, detail="Telegram n'a pas pu envoyer le code. Réessaie plus tard.") from None
        pending[user_id] = {
            "client": client,
            "phone": phone,
            "phone_code_hash": sent.phone_code_hash,
            "expires_at": time.time() + 600,
        }

    # Never expose the phone_code_hash, phone number, OTP, or session material.
    return {
        "status": "code_sent",
        "expires_in_seconds": 600,
        **sent_code_metadata(sent),
    }


@app.post("/telegram/auth/qr/start")
async def auth_qr_start(user_id: str = Depends(current_user)):
    require_telegram_config()
    old = pending.pop(user_id, None)
    if old:
        try:
            await old["client"].disconnect()
        except Exception:
            pass
    client = TelegramClient(StringSession(), API_ID, API_HASH)
    try:
        await client.connect()
        qr = await client.qr_login()
    except FloodWaitError as exc:
        await client.disconnect()
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    except Exception as exc:
        await client.disconnect()
        logger.warning("Telegram QR start failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Impossible de créer le QR code Telegram. Réessaie.") from None
    item = {"client": client, "qr": qr, "mode": "qr", "qr_status": "waiting", "expires_at": time.time() + 600}
    pending[user_id] = item
    item["qr_task"] = asyncio.create_task(watch_qr_login(user_id, item))
    return {"status": "qr_ready", "qr_url": qr.url, "qr_image": qr_image_data(qr.url), "expires_in_seconds": 35}


@app.get("/telegram/auth/qr/status")
async def auth_qr_status(user_id: str = Depends(current_user)):
    item = get_pending(user_id)
    if item.get("mode") != "qr":
        raise HTTPException(status_code=409, detail="Aucune connexion QR en cours.")
    return {"status": item.get("qr_status", "waiting")}


@app.post("/telegram/auth/qr/refresh")
async def auth_qr_refresh(user_id: str = Depends(current_user)):
    item = get_pending(user_id)
    if item.get("mode") != "qr":
        raise HTTPException(status_code=409, detail="Aucune connexion QR en cours.")
    if item.get("qr_status") == "connected":
        return {"status": "connected"}
    try:
        qr = await item["client"].qr_login()
        item["qr"] = qr
        item["qr_status"] = "waiting"
        item["expires_at"] = time.time() + 600
        item["qr_task"] = asyncio.create_task(watch_qr_login(user_id, item))
        return {"status": "qr_ready", "qr_url": qr.url, "qr_image": qr_image_data(qr.url), "expires_in_seconds": 35}
    except Exception as exc:
        logger.warning("Telegram QR refresh failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Impossible de renouveler le QR code. Réessaie.") from None


@app.post("/telegram/auth/resend")
async def auth_resend(user_id: str = Depends(current_user)):
    require_telegram_config()
    item = get_pending(user_id)
    try:
        sent = await item["client"].resend_code_request(
            item["phone"], item["phone_code_hash"]
        )
        item["phone_code_hash"] = sent.phone_code_hash
        item["expires_at"] = time.time() + 600
        return {
            "status": "code_resent",
            "expires_in_seconds": 600,
            **sent_code_metadata(sent),
        }
    except FloodWaitError as exc:
        raise HTTPException(
            status_code=429,
            detail=f"Telegram demande d'attendre {exc.seconds} secondes avant une nouvelle tentative.",
        ) from None
    except Exception as exc:
        # Log the Telegram RPC error class/message for diagnosis; never log phone, OTP, or session data.
        logger.warning("Telegram resend failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Telegram ne permet pas encore de renvoyer le code. Attends le délai indiqué puis réessaie.",
        ) from None


@app.post("/telegram/auth/code")
async def auth_code(body: CodeRequest, user_id: str = Depends(current_user)):
    require_telegram_config()
    item = get_pending(user_id)
    try:
        await item["client"].sign_in(
            phone=item["phone"],
            code=body.code.strip(),
            phone_code_hash=item["phone_code_hash"],
        )
    except SessionPasswordNeededError:
        return {"status": "password_required"}
    except (PhoneCodeInvalidError, PhoneCodeExpiredError):
        raise HTTPException(status_code=400, detail="Code Telegram invalide ou expiré.") from None
    except Exception:
        raise HTTPException(status_code=502, detail="Échec de la vérification Telegram.") from None
    session_string = item["client"].session.save()
    save_session(user_id, session_string)
    await item["client"].disconnect()
    pending.pop(user_id, None)
    return {"status": "connected"}


@app.post("/telegram/auth/password")
async def auth_password(body: PasswordRequest, user_id: str = Depends(current_user)):
    require_telegram_config()
    item = get_pending(user_id)
    try:
        await item["client"].sign_in(password=body.password)
    except PasswordHashInvalidError:
        raise HTTPException(status_code=400, detail="Mot de passe Telegram incorrect.") from None
    except Exception:
        raise HTTPException(status_code=502, detail="Échec de la vérification en deux étapes.") from None
    save_session(user_id, item["client"].session.save())
    await item["client"].disconnect()
    pending.pop(user_id, None)
    return {"status": "connected"}


@app.get("/telegram/status")
async def telegram_status(user_id: str = Depends(current_user)):
    return {"connected": session_path(user_id).exists()}


@app.get("/telegram/me")
async def telegram_me(user_id: str = Depends(current_user)):
    client = await authorized_client(user_id)
    try:
        me = await client.get_me()
        if me is None:
            raise HTTPException(status_code=401, detail="La session Telegram n'est plus valide. Reconnectez votre compte.")
        return {
            "id": str(me.id),
            "username": getattr(me, "username", None),
            "first_name": getattr(me, "first_name", None),
            "last_name": getattr(me, "last_name", None),
            "verified": bool(getattr(me, "verified", False)),
        }
    finally:
        await client.disconnect()


@app.get("/telegram/groups")
async def telegram_groups(user_id: str = Depends(current_user)):
    """List every group the authenticated Telegram account currently belongs to."""
    client = await authorized_client(user_id)
    groups = []
    try:
        # Telethon defaults iter_dialogs() to a limited page. Explicitly use
        # limit=None so the account's full dialog list is traversed.
        async for dialog in client.iter_dialogs(limit=None):
            entity = dialog.entity
            is_group = isinstance(entity, types.Chat) or (
                isinstance(entity, types.Channel)
                and (
                    getattr(entity, "megagroup", False)
                    or getattr(entity, "gigagroup", False)
                )
            )
            if not is_group:
                continue
            groups.append({
                "id": str(dialog.id),
                "title": str(dialog.title or "Groupe sans nom")[:300],
                "username": getattr(entity, "username", None),
                "kind": "group",
                "participants_count": getattr(entity, "participants_count", None),
                "unread_count": int(getattr(dialog, "unread_count", 0) or 0),
            })
        groups.sort(key=lambda item: item["title"].casefold())
        return {"groups": groups, "count": len(groups)}
    except FloodWaitError as exc:
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    finally:
        await client.disconnect()


async def _get_accessible_group(client: TelegramClient, group_id: int):
    """Resolve a group only if it appears in this user's own Telegram dialogs."""
    async for dialog in client.iter_dialogs(limit=None):
        entity = dialog.entity
        is_group = isinstance(entity, types.Chat) or (
            isinstance(entity, types.Channel)
            and (getattr(entity, "megagroup", False) or getattr(entity, "gigagroup", False))
        )
        if dialog.id == group_id and is_group:
            return entity
    return None


def _serialize_group_message(message: Any) -> dict[str, Any] | None:
    text_value = (getattr(message, "message", None) or "").strip()
    if not text_value:
        return None
    sender = getattr(message, "sender", None)
    sender_name = None
    if sender is not None:
        sender_name = " ".join(part for part in [
            getattr(sender, "first_name", None),
            getattr(sender, "last_name", None),
        ] if part) or getattr(sender, "title", None) or getattr(sender, "username", None)
    return {
        "id": str(message.id),
        "date": message.date.isoformat() if getattr(message, "date", None) else None,
        "text": text_value[:12000],
        "sender_id": str(getattr(message, "sender_id", "") or "") or None,
        "sender": str(sender_name)[:200] if sender_name else None,
    }


@app.get("/telegram/groups/{group_id}/messages")
async def telegram_group_messages(
    group_id: int,
    q: str = "",
    limit: int = 50,
    user_id: str = Depends(current_user),
):
    """Search messages only after confirming the group belongs to this user's dialogs."""
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=422, detail="La limite doit être comprise entre 1 et 100.")
    query = q.strip()[:200]
    client = await authorized_client(user_id)
    try:
        target = await _get_accessible_group(client, group_id)
        if target is None:
            raise HTTPException(status_code=404, detail="Ce groupe n'est pas accessible depuis le compte Telegram connecté.")
        messages = []
        async for message in client.iter_messages(target, search=query or None, limit=limit):
            item = _serialize_group_message(message)
            if item:
                messages.append(item)
        return {"group_id": str(group_id), "query": query, "messages": messages, "count": len(messages)}
    except FloodWaitError as exc:
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    finally:
        await client.disconnect()


@app.get("/telegram/groups/{group_id}/history")
async def telegram_group_history(
    group_id: int,
    before_id: int = 0,
    limit: int = 100,
    user_id: str = Depends(current_user),
):
    """Read a bounded page of older messages from a group the current user can access."""
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=422, detail="La limite doit être comprise entre 1 et 100.")
    if before_id < 0:
        raise HTTPException(status_code=422, detail="Curseur d'historique invalide.")
    client = await authorized_client(user_id)
    try:
        target = await _get_accessible_group(client, group_id)
        if target is None:
            raise HTTPException(status_code=404, detail="Ce groupe n'est pas accessible depuis le compte Telegram connecté.")
        messages = []
        last_seen_id = 0
        scanned = 0
        async for message in client.iter_messages(target, limit=limit, offset_id=before_id or 0):
            scanned += 1
            last_seen_id = int(message.id)
            item = _serialize_group_message(message)
            if item:
                messages.append(item)
        return {
            "group_id": str(group_id),
            "messages": messages,
            "count": len(messages),
            "next_before_id": last_seen_id if scanned == limit else None,
            "has_more": scanned == limit,
        }
    except FloodWaitError as exc:
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    finally:
        await client.disconnect()


def _external_index_item(provider: str, item: dict[str, Any]) -> dict[str, Any] | None:
    url = str(item.get("url") or "").strip()
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None
    return {
        "provider": provider,
        "title": str(item.get("title") or "Source publique")[:500],
        "url": url[:2048],
        "snippet": str(item.get("snippet") or "")[:2000],
        "published_at": item.get("published_at"),
        "domain": parsed.netloc.lower(),
        "match_basis": "exact_username_query",
        "identity_match": "unverified",
    }


async def _brave_public_index(username: str) -> dict[str, Any]:
    if not BRAVE_SEARCH_API_KEY:
        return {"provider": "Brave Search", "status": "not_configured", "results": []}
    query = f'site:t.me "{username}" OR site:telegram.me "{username}"'
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                "https://api.search.brave.com/res/v1/web/search",
                params={"q": query, "count": 10, "safesearch": "moderate"},
                headers={"X-Subscription-Token": BRAVE_SEARCH_API_KEY, "Accept": "application/json"},
            )
        if response.status_code == 429:
            return {"provider": "Brave Search", "status": "rate_limited", "results": []}
        response.raise_for_status()
        payload = response.json()
        items = []
        for item in payload.get("web", {}).get("results", []):
            normalized = _external_index_item("Brave Search", {
                "title": item.get("title"), "url": item.get("url"),
                "snippet": item.get("description"), "published_at": item.get("page_age"),
            })
            if normalized:
                items.append(normalized)
        return {"provider": "Brave Search", "status": "ok", "results": items}
    except Exception as exc:
        logger.warning("Brave public index failed (%s)", type(exc).__name__)
        return {"provider": "Brave Search", "status": "unavailable", "results": []}


async def _gdelt_public_index(username: str) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                "https://api.gdeltproject.org/api/v2/doc/doc",
                params={
                    "query": f'"{username}"',
                    "mode": "ArtList", "format": "json", "maxrecords": 10,
                    "timespan": "3m", "sort": "DateDesc",
                },
                headers={"User-Agent": "ORVYN-public-index/1.0"},
            )
        if response.status_code == 429:
            return {"provider": "GDELT News", "status": "rate_limited", "results": []}
        response.raise_for_status()
        payload = response.json()
        items = []
        for item in payload.get("articles", []):
            normalized = _external_index_item("GDELT News", {
                "title": item.get("title"), "url": item.get("url"),
                "snippet": item.get("seendate") or item.get("domain"),
                "published_at": item.get("seendate"),
            })
            if normalized:
                items.append(normalized)
        return {"provider": "GDELT News", "status": "ok", "results": items}
    except Exception as exc:
        logger.warning("GDELT public index failed (%s)", type(exc).__name__)
        return {"provider": "GDELT News", "status": "unavailable", "results": []}


async def _wikimedia_public_index(username: str) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query", "list": "search", "srsearch": f'"{username}"',
                    "srnamespace": 0, "srlimit": 10, "format": "json",
                },
                headers={"User-Agent": "ORVYN-public-index/1.0 (public-source discovery)"},
            )
        if response.status_code == 429:
            return {"provider": "Wikimedia", "status": "rate_limited", "results": []}
        response.raise_for_status()
        items = []
        for item in response.json().get("query", {}).get("search", []):
            title = item.get("title") or ""
            normalized = _external_index_item("Wikimedia", {
                "title": title,
                "url": "https://en.wikipedia.org/wiki/" + quote(title.replace(" ", "_"), safe="()"),
                "snippet": re.sub(r"<[^>]+>", "", item.get("snippet") or ""),
            })
            if normalized:
                items.append(normalized)
        return {"provider": "Wikimedia", "status": "ok", "results": items}
    except Exception as exc:
        logger.warning("Wikimedia public index failed (%s)", type(exc).__name__)
        return {"provider": "Wikimedia", "status": "unavailable", "results": []}


@app.get("/telegram/public-index/{username}")
async def telegram_public_index(username: str, user_id: str = Depends(current_user)):
    """Search independent public indexes; external username matches are never identity proof."""
    clean = username.strip().lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", clean):
        raise HTTPException(status_code=422, detail="Username Telegram invalide.")

    providers = await asyncio.gather(
        _brave_public_index(clean),
        _gdelt_public_index(clean),
        _wikimedia_public_index(clean),
    )
    results = []
    seen_urls = set()
    for provider in providers:
        for item in provider["results"]:
            key = item["url"].rstrip("/").lower()
            if key not in seen_urls:
                seen_urls.add(key)
                results.append(item)
    results.sort(key=lambda item: (item["published_at"] or ""), reverse=True)
    return {
        "target_username": clean,
        "collected_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "providers": [{"name": p["provider"], "status": p["status"], "count": len(p["results"])} for p in providers],
        "count": len(results),
        "results": results,
        "interpretation": "Les résultats externes correspondent à une recherche textuelle du username. Ils ne prouvent pas que les pages ou personnes trouvées appartiennent au compte Telegram cible.",
    }


@app.get("/telegram/public-accounts/{username}")
async def telegram_public_account(username: str, user_id: str = Depends(current_user)):
    clean = username.strip().lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", clean):
        raise HTTPException(status_code=422, detail="Username Telegram invalide.")
    client = await authorized_client(user_id)
    try:
        try:
            entity = await client.get_entity(clean)
        except FloodWaitError as exc:
            raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
        except Exception:
            raise HTTPException(status_code=404, detail="Compte Telegram public introuvable ou inaccessible.") from None
        if not isinstance(entity, User):
            raise HTTPException(status_code=422, detail="Cette cible n'est pas un compte personnel. Les groupes et chaînes ne sont pas pris en charge.")
        try:
            full = await client(GetFullUserRequest(entity))
            about = getattr(full, "about", None)
        except Exception:
            about = None
        first = getattr(entity, "first_name", None) or ""
        last = getattr(entity, "last_name", None) or ""
        display_name = " ".join(x for x in (first, last) if x).strip() or None
        photo = getattr(entity, "photo", None)
        photo_id = str(getattr(photo, "photo_id", "")) or None if photo else None
        current_username = getattr(entity, "username", None) or clean
        return {
            "id": str(entity.id),
            "username": current_username,
            "display_name": display_name,
            "bio": about or None,
            "verified": bool(getattr(entity, "verified", False)),
            "scam": bool(getattr(entity, "scam", False)),
            "fake": bool(getattr(entity, "fake", False)),
            "bot": bool(getattr(entity, "bot", False)),
            "deleted": bool(getattr(entity, "deleted", False)),
            "photo_available": bool(photo),
            "photo_id": photo_id,
            "observed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "profile_url": f"https://t.me/{current_username}",
        }
    finally:
        await client.disconnect()

@app.get("/telegram/public-research/{username}")
async def telegram_public_research(username: str, user_id: str = Depends(current_user)):
    """Build one provenance-preserving dossier from public Telegram profile, authored posts and mentions."""
    clean = username.strip().lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", clean):
        raise HTTPException(status_code=422, detail="Username Telegram invalide.")

    # Reuse the narrowly scoped collectors so every evidence family keeps its own
    # attribution rules. No private chats, contacts, phone numbers or hidden fields.
    profile = await telegram_public_account(clean, user_id)
    authored_result = await telegram_public_authored(clean, user_id)
    mentions_result = await telegram_public_mentions(clean, 0, user_id)

    collected_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    authored = authored_result.get("posts", [])
    mentions = mentions_result.get("posts", [])

    # Keep authored content and third-party mentions separate. A post can appear in
    # both searches; the shared URL makes the overlap explicit without double-counting.
    authored_urls = {post.get("url") for post in authored if post.get("url")}
    for post in mentions:
        post["also_found_as_authored"] = bool(post.get("url") in authored_urls)

    authored_cap = authored_result.get("pages_scanned", 0) >= 75
    mentions_cap = mentions_result.get("pages_scanned", 0) >= 10
    return {
        "target": profile,
        "authored_publications": authored,
        "public_mentions": mentions,
        "collection": {
            "collected_at": collected_at,
            "source": "Telegram public search and public profile fields",
            "scope": "Publicly accessible profile fields and public messages returned by Telegram search",
            "counts": {
                "authored": len(authored),
                "mentions": len(mentions),
                "overlap": sum(1 for post in mentions if post.get("also_found_as_authored")),
                "target_authored_mentions": sum(1 for post in mentions if post.get("author_attribution") == "target"),
                "third_party_mentions": sum(1 for post in mentions if post.get("author_attribution") == "other"),
                "unknown_authors": sum(1 for post in mentions if post.get("author_attribution") == "unknown"),
            },
            "coverage": {
                "authored_search": "capped" if authored_cap else "observed",
                "mention_search": "capped" if mentions_cap else "observed",
                "complete_history_claimed": False,
                "note": "Telegram search is not a complete archive. Results describe only the public items returned during this collection.",
            },
            "search_terms": authored_result.get("search_terms", []),
            "pages_scanned": {
                "authored": authored_result.get("pages_scanned", 0),
                "mentions": mentions_result.get("pages_scanned", 0),
            },
            "has_more_mentions": mentions_result.get("has_more", False),
            "next_mentions_cursor": mentions_result.get("next_offset_rate"),
        },
    }


@app.delete("/telegram/disconnect")
async def telegram_disconnect(user_id: str = Depends(current_user)):
    item = pending.pop(user_id, None)
    if item:
        try:
            await item["client"].disconnect()
        except Exception:
            pass
    remove_session(user_id)
    return {"status": "disconnected"}


@app.get("/telegram/public-authored/{username}")
async def telegram_public_authored(username: str, user_id: str = Depends(current_user)):
    """Find publicly indexed messages authored by the target personal account."""
    clean = username.strip().lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", clean):
        raise HTTPException(status_code=422, detail="Username Telegram invalide.")

    client = await authorized_client(user_id)
    try:
        try:
            target = await client.get_entity(clean)
        except Exception:
            raise HTTPException(status_code=404, detail="Compte Telegram public introuvable ou inaccessible.") from None

        if not isinstance(target, User):
            raise HTTPException(status_code=422, detail="La cible doit être un compte personnel.")

        terms = []
        for value in (
            getattr(target, "username", None),
            getattr(target, "first_name", None),
            getattr(target, "last_name", None),
        ):
            value = (value or "").strip()
            if value and value not in terms:
                terms.append(value[:64])

        found: dict[str, dict[str, Any]] = {}
        pages_scanned = 0
        # The previous implementation stopped after only 3 pages per term.
        # Scan substantially deeper so older public posts are not cut off.
        max_pages_per_term = 25

        for term in terms[:3]:
            cursor = 0
            for _ in range(max_pages_per_term):
                try:
                    result = await client(functions.messages.SearchGlobalRequest(
                        q=term,
                        filter=types.InputMessagesFilterEmpty(),
                        min_date=None,
                        max_date=None,
                        offset_rate=cursor,
                        offset_peer=types.InputPeerEmpty(),
                        offset_id=0,
                        limit=100,
                    ))
                except FloodWaitError as exc:
                    raise HTTPException(
                        status_code=429,
                        detail=f"Telegram demande d'attendre {exc.seconds} secondes.",
                    ) from None
                except Exception as exc:
                    logger.warning(
                        "Telegram public authored search failed (%s)",
                        type(exc).__name__,
                    )
                    break

                pages_scanned += 1
                chats = {
                    getattr(chat, "id", None): chat
                    for chat in getattr(result, "chats", [])
                }

                for message in getattr(result, "messages", []) or []:
                    sender = getattr(message, "from_id", None)
                    if getattr(sender, "user_id", None) != target.id:
                        continue

                    peer = getattr(message, "peer_id", None)
                    chat = chats.get(getattr(peer, "channel_id", None))
                    source_username = getattr(chat, "username", None) if chat else None
                    if not source_username:
                        continue

                    message_id = getattr(message, "id", None)
                    if not message_id:
                        continue

                    published = getattr(message, "date", None)
                    post_id = f"{source_username}:{message_id}"
                    found[post_id] = {
                        "id": post_id,
                        "at": published.isoformat() if published else time.strftime(
                            "%Y-%m-%dT%H:%M:%SZ", time.gmtime()
                        ),
                        "excerpt": (getattr(message, "message", None) or "")[:4000],
                        "url": f"https://t.me/{source_username}/{message_id}",
                        "source_username": source_username,
                        "source_title": getattr(chat, "title", None),
                    }

                next_rate = getattr(result, "next_rate", None)
                messages = getattr(result, "messages", None) or []
                if next_rate is None or not messages:
                    break

                try:
                    next_rate = int(next_rate)
                except (TypeError, ValueError):
                    break

                if next_rate == cursor:
                    break

                cursor = next_rate

        posts = sorted(found.values(), key=lambda item: item["at"])
        return {
            "target_username": clean,
            "posts": posts,
            "count": len(posts),
            "pages_scanned": pages_scanned,
            "search_terms": terms,
            "scope": "Public Telegram messages where Telegram identifies the target user as sender.",
            "history_depth": f"up to {max_pages_per_term} pages per search term",
        }
    finally:
        await client.disconnect()


@app.get("/telegram/public-mentions/{username}")
def public_message_author_attribution(message: Any, target_id: int) -> str:
    sender = getattr(message, "from_id", None)
    sender_user_id = getattr(sender, "user_id", None)
    if sender_user_id is not None:
        return "target" if sender_user_id == target_id else "other"
    if getattr(sender, "channel_id", None) is not None or getattr(sender, "chat_id", None) is not None:
        return "other"
    return "unknown"


async def telegram_public_mentions(
    username: str,
    offset_rate: int = 0,
    user_id: str = Depends(current_user),
):
    """Search paginated public Telegram posts that explicitly mention a target username."""
    clean = username.strip().lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", clean):
        raise HTTPException(status_code=422, detail="Username Telegram invalide.")
    if offset_rate < 0:
        raise HTTPException(status_code=422, detail="Curseur de pagination invalide.")

    client = await authorized_client(user_id)
    try:
        try:
            target = await client.get_entity(clean)
        except Exception:
            raise HTTPException(status_code=404, detail="Compte Telegram public introuvable ou inaccessible.") from None
        if not isinstance(target, User):
            raise HTTPException(status_code=422, detail="La cible doit être un compte personnel.")

        posts_by_id: dict[str, dict[str, Any]] = {}
        cursor = offset_rate
        next_offset_rate: int | None = None
        pages_scanned = 0
        max_pages = 10
        mention_pattern = re.compile(
            r"(?<![A-Za-z0-9_])@" + re.escape(clean) + r"(?![A-Za-z0-9_])",
            re.IGNORECASE,
        )

        while pages_scanned < max_pages:
            try:
                result = await client(functions.messages.SearchGlobalRequest(
                    q=f"@{clean}",
                    filter=types.InputMessagesFilterEmpty(),
                    min_date=None,
                    max_date=None,
                    offset_rate=cursor,
                    offset_peer=types.InputPeerEmpty(),
                    offset_id=0,
                    limit=100,
                ))
            except FloodWaitError as exc:
                raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
            except Exception as exc:
                logger.warning("Telegram public mention search failed (%s)", type(exc).__name__)
                raise HTTPException(status_code=502, detail="La recherche des publications publiques Telegram a échoué.") from None

            pages_scanned += 1
            messages = getattr(result, "messages", []) or []
            chats = {getattr(chat, "id", None): chat for chat in getattr(result, "chats", [])}
            users = {getattr(user, "id", None): user for user in getattr(result, "users", [])}
            for message in messages:
                body = getattr(message, "message", None) or ""
                if not body or not mention_pattern.search(body):
                    continue
                peer = getattr(message, "peer_id", None)
                channel_id = getattr(peer, "channel_id", None)
                chat = chats.get(channel_id)
                source_username = getattr(chat, "username", None) if chat else None
                if not source_username:
                    continue
                message_id = getattr(message, "id", None)
                published = getattr(message, "date", None)
                post_id = f"{source_username}:{message_id}"
                author_attribution = public_message_author_attribution(message, target.id)
                sender = getattr(message, "from_id", None)
                sender_user = users.get(getattr(sender, "user_id", None))
                sender_channel = chats.get(getattr(sender, "channel_id", None))
                author_username = (
                    getattr(sender_user, "username", None)
                    or getattr(sender_channel, "username", None)
                    if sender_user or sender_channel else None
                )
                posts_by_id[post_id] = {
                    "id": post_id,
                    "at": published.isoformat() if published else time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "excerpt": body[:4000],
                    "url": f"https://t.me/{source_username}/{message_id}",
                    "source_username": source_username,
                    "source_title": getattr(chat, "title", None),
                    "author_attribution": author_attribution,
                    "author_username": author_username,
                }

            next_rate = getattr(result, "next_rate", None)
            if next_rate is None or not messages:
                break
            try:
                next_rate = int(next_rate)
            except (TypeError, ValueError):
                break
            if next_rate == cursor:
                break
            next_offset_rate = next_rate
            cursor = next_rate

        # The first Telegram search page is newest-first; ORVYN deliberately presents
        # the oldest item in each collected batch first for historical investigation.
        posts = sorted(posts_by_id.values(), key=lambda post: post["at"])
        return {
            "target_username": clean,
            "collected_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "searched_public_messages": True,
            "posts": posts,
            "count": len(posts),
            "pages_scanned": pages_scanned,
            "has_more": next_offset_rate is not None,
            "next_offset_rate": next_offset_rate,
        }
    finally:
        await client.disconnect()


# Per-user Bot API tokens are encrypted at rest and never returned.
if __package__:
    from .telegram_bots import build_router as build_telegram_bot_router
else:  # Running as `uvicorn main:app` from the backend directory.
    from telegram_bots import build_router as build_telegram_bot_router
app.include_router(build_telegram_bot_router(current_user, fernet, DATA_DIR))


# Private user-owned Telegram export resources (original files + SQLite index).
try:
    from .resources import build_router as build_resources_router
except ImportError:
    from resources import build_router as build_resources_router
app.include_router(build_resources_router(current_user, DATA_DIR))

# OAuth 2.1 authorization endpoints used by Gemini Connected Apps.
try:
    from .oauth import router as oauth_router
except ImportError:
    from oauth import router as oauth_router
app.include_router(oauth_router)

# Read-only MCP endpoint for assistants with custom MCP support.
app.mount("/mcp", mcp_http_app)

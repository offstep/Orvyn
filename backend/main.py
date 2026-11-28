import asyncio
import base64
import logging
import io
import os
import re
import time
from pathlib import Path
from typing import Any

import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from telethon import TelegramClient
from telethon.errors import (
    FloodWaitError,
    PasswordHashInvalidError,
    PhoneCodeExpiredError,
    PhoneCodeInvalidError,
    SessionPasswordNeededError,
)
from telethon.sessions import StringSession
import qrcode

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
API_ID = int(os.environ.get("TELEGRAM_API_ID", "0"))
API_HASH = os.environ.get("TELEGRAM_API_HASH", "")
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
app = FastAPI(title="ORVYN Telegram API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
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
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", user_id):
        raise HTTPException(status_code=401, detail="Identifiant utilisateur invalide.")
    return DATA_DIR / f"{user_id}.enc"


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
        logger.warning("Telegram QR login failed (%s): %s", type(exc).__name__, str(exc))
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
        logger.warning("Telegram QR start failed (%s): %s", type(exc).__name__, str(exc))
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
        logger.warning("Telegram QR refresh failed (%s): %s", type(exc).__name__, str(exc))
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
        logger.warning("Telegram resend failed (%s): %s", type(exc).__name__, str(exc))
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


async def authorized_client(user_id: str) -> TelegramClient:
    require_telegram_config()
    session_string = load_session(user_id)
    client = TelegramClient(StringSession(session_string), API_ID, API_HASH)
    await client.connect()
    if not await client.is_user_authorized():
        await client.disconnect()
        remove_session(user_id)
        raise HTTPException(status_code=401, detail="Session Telegram expirée. Reconnecte ton compte.")
    return client


@app.get("/telegram/me")
async def telegram_me(user_id: str = Depends(current_user)):
    client = await authorized_client(user_id)
    try:
        me = await client.get_me()
        return {
            "id": str(me.id),
            "username": getattr(me, "username", None),
            "first_name": getattr(me, "first_name", None),
            "last_name": getattr(me, "last_name", None),
            "phone": None,
            "verified": bool(getattr(me, "verified", False)),
        }
    finally:
        await client.disconnect()


@app.get("/telegram/groups/search")
async def telegram_groups_search(
    q: str = "",
    limit: int = 50,
    user_id: str = Depends(current_user),
):
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=422, detail="La limite doit être comprise entre 1 et 100.")
    client = await authorized_client(user_id)
    try:
        query = q.strip().casefold()
        groups = []
        async for dialog in client.iter_dialogs():
            entity = dialog.entity
            if not (getattr(entity, "megagroup", False) or getattr(entity, "broadcast", False)):
                continue
            title = dialog.name or ""
            username = getattr(entity, "username", None)
            haystack = f"{title} {username or ''}".casefold()
            if query and query not in haystack:
                continue
            groups.append({
                "id": str(entity.id),
                "title": title,
                "username": username,
                "kind": "channel" if getattr(entity, "broadcast", False) else "group",
            })
            if len(groups) >= limit:
                break
        return {"groups": groups, "query": q, "count": len(groups)}
    finally:
        await client.disconnect()


@app.get("/telegram/groups/{group_id}")
async def telegram_group_detail(group_id: str, user_id: str = Depends(current_user)):
    if not re.fullmatch(r"-?[0-9]+", group_id):
        raise HTTPException(status_code=422, detail="Identifiant de groupe invalide.")
    client = await authorized_client(user_id)
    try:
        entity = await client.get_entity(int(group_id))
        if not (getattr(entity, "megagroup", False) or getattr(entity, "broadcast", False)):
            raise HTTPException(status_code=404, detail="Ce chat n'est pas un groupe ou canal.")
        participants = getattr(entity, "participants_count", None)
        return {
            "id": str(entity.id),
            "title": getattr(entity, "title", None),
            "username": getattr(entity, "username", None),
            "kind": "channel" if getattr(entity, "broadcast", False) else "group",
            "description": getattr(entity, "about", None),
            "members_count": participants,
            "verified": bool(getattr(entity, "verified", False)),
            "scam": bool(getattr(entity, "scam", False)),
            "fake": bool(getattr(entity, "fake", False)),
        }
    finally:
        await client.disconnect()


@app.get("/telegram/groups/{group_id}/messages")
async def telegram_group_messages(
    group_id: str,
    limit: int = 50,
    user_id: str = Depends(current_user),
):
    if not re.fullmatch(r"-?[0-9]+", group_id):
        raise HTTPException(status_code=422, detail="Identifiant de groupe invalide.")
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=422, detail="La limite doit être comprise entre 1 et 100.")
    client = await authorized_client(user_id)
    try:
        entity = await client.get_entity(int(group_id))
        if not (getattr(entity, "megagroup", False) or getattr(entity, "broadcast", False)):
            raise HTTPException(status_code=404, detail="Ce chat n'est pas un groupe ou canal.")
        messages = []
        async for message in client.iter_messages(entity, limit=limit):
            text = message.message or ""
            messages.append({
                "id": str(message.id),
                "date": message.date.isoformat() if message.date else None,
                "text": text,
                "has_media": bool(message.media),
                "views": getattr(message, "views", None),
                "forwards": getattr(message, "forwards", None),
            })
        return {"messages": messages, "count": len(messages)}
    finally:
        await client.disconnect()


@app.get("/telegram/groups")
async def telegram_groups(user_id: str = Depends(current_user)):
    require_telegram_config()
    session_string = load_session(user_id)
    client = TelegramClient(StringSession(session_string), API_ID, API_HASH)
    try:
        await client.connect()
        if not await client.is_user_authorized():
            remove_session(user_id)
            raise HTTPException(status_code=401, detail="Session Telegram expirée. Reconnecte ton compte.")
        groups = []
        async for dialog in client.iter_dialogs():
            entity = dialog.entity
            if getattr(entity, "megagroup", False) or getattr(entity, "broadcast", False):
                groups.append({
                    "id": str(entity.id),
                    "title": dialog.name,
                    "username": getattr(entity, "username", None),
                    "kind": "channel" if getattr(entity, "broadcast", False) else "group",
                })
        return {"groups": groups}
    except HTTPException:
        raise
    except FloodWaitError as exc:
        raise HTTPException(status_code=429, detail=f"Telegram demande d'attendre {exc.seconds} secondes.") from None
    except Exception:
        raise HTTPException(status_code=502, detail="Impossible de récupérer les groupes accessibles.") from None
    finally:
        await client.disconnect()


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

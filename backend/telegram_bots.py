"""Per-user Telegram Bot API connections for ORVYN."""
import os
import re
import uuid
from pathlib import Path
from typing import Callable

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field


class BotConnectRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class BotSendRequest(BaseModel):
    chat_id: str = Field(min_length=1, max_length=128)
    text: str = Field(min_length=1, max_length=4096)


def build_router(current_user: Callable, fernet: Fernet, data_dir: Path) -> APIRouter:
    router = APIRouter(prefix="/telegram/bot", tags=["Telegram bots"])

    def token_path(user_id: str) -> Path:
        try:
            safe_id = str(uuid.UUID(user_id))
        except (ValueError, AttributeError):
            raise HTTPException(status_code=401, detail="Identifiant utilisateur invalide.") from None
        return data_dir / f"{safe_id}.bot.enc"

    def load_token(user_id: str) -> str:
        try:
            return fernet.decrypt(token_path(user_id).read_bytes()).decode("utf-8")
        except (FileNotFoundError, InvalidToken, UnicodeDecodeError):
            raise HTTPException(status_code=404, detail="Aucun bot Telegram connecté.") from None

    def save_token(user_id: str, token: str) -> None:
        target = token_path(user_id)
        temporary = target.with_suffix(".tmp")
        temporary.write_bytes(fernet.encrypt(token.encode("utf-8")))
        os.chmod(temporary, 0o600)
        temporary.replace(target)

    async def telegram_call(token: str, method: str, payload: dict | None = None) -> dict:
        url = f"https://api.telegram.org/bot{token}/{method}"
        try:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=False) as client:
                response = await client.get(url) if payload is None else await client.post(url, json=payload)
                data = response.json()
        except Exception:
            raise HTTPException(status_code=502, detail="Le service Bot API Telegram est temporairement indisponible.") from None
        if response.status_code == 429:
            raise HTTPException(status_code=429, detail="Telegram limite temporairement les requêtes de ce bot.")
        if not response.is_success or not data.get("ok"):
            description = str(data.get("description") or "Requête Bot API refusée.")[:180]
            raise HTTPException(status_code=400, detail=description)
        return data.get("result") or {}

    @router.post("/connect")
    async def connect_bot(body: BotConnectRequest, user_id: str = Depends(current_user)):
        token = body.token.strip()
        if not re.fullmatch(r"[0-9]{5,}:[A-Za-z0-9_-]{20,}", token):
            raise HTTPException(status_code=422, detail="Format de token Bot Telegram invalide.")
        bot = await telegram_call(token, "getMe")
        if not bot.get("is_bot") or not bot.get("id"):
            raise HTTPException(status_code=400, detail="Ce token ne correspond pas à un bot Telegram.")
        save_token(user_id, token)
        return {"connected": True, "bot": {
            "id": str(bot["id"]), "username": bot.get("username"),
            "first_name": bot.get("first_name"), "is_bot": True,
        }}

    @router.get("/status")
    async def bot_status(user_id: str = Depends(current_user)):
        try:
            token = load_token(user_id)
        except HTTPException as exc:
            if exc.status_code == 404:
                return {"connected": False, "bot": None}
            raise
        bot = await telegram_call(token, "getMe")
        return {"connected": True, "bot": {
            "id": str(bot["id"]), "username": bot.get("username"),
            "first_name": bot.get("first_name"), "is_bot": bool(bot.get("is_bot")),
        }}

    @router.post("/send")
    async def send_bot_message(body: BotSendRequest, user_id: str = Depends(current_user)):
        token = load_token(user_id)
        result = await telegram_call(token, "sendMessage", {
            "chat_id": body.chat_id.strip(), "text": body.text,
            "disable_web_page_preview": True,
        })
        return {"sent": True, "message_id": result.get("message_id"),
                "chat_id": str((result.get("chat") or {}).get("id", body.chat_id)),
                "date": result.get("date")}

    @router.delete("/disconnect")
    async def disconnect_bot(user_id: str = Depends(current_user)):
        token_path(user_id).unlink(missing_ok=True)
        return {"connected": False}

    return router

from __future__ import annotations

import base64
import hashlib
import html
import hmac
import json
import os
import secrets
import sqlite3
import time
from pathlib import Path
from urllib.parse import parse_qs, urlencode

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse

router = APIRouter()
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data/sessions"))
DB_PATH = DATA_DIR / "oauth.sqlite3"
ISSUER = os.environ.get("ORVYN_PUBLIC_URL", "https://orvyn-telegram-api-production.up.railway.app").rstrip("/")
ACCESS_TTL = 3600
REFRESH_TTL = 60 * 60 * 24 * 90


def _db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id TEXT PRIMARY KEY, client_name TEXT NOT NULL,
        redirect_uris TEXT NOT NULL, created_at INTEGER NOT NULL
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS oauth_codes (
        code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL,
        state TEXT, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS oauth_refresh (
        token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
    )""")
    db.commit()
    return db


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _secret() -> bytes:
    value = os.environ.get("ORVYN_OAUTH_SIGNING_SECRET", "").strip()
    if not value:
        raise RuntimeError("ORVYN_OAUTH_SIGNING_SECRET is not configured")
    return value.encode()


def _issue_access(client_id: str) -> str:
    now = int(time.time())
    payload = _b64(json.dumps({
        "iss": ISSUER, "aud": ISSUER + "/mcp/",
        "sub": os.environ.get("ORVYN_MCP_OWNER_ID", ""),
        "client_id": client_id, "iat": now, "exp": now + ACCESS_TTL,
        "scope": "mcp",
    }, separators=(",", ":")).encode())
    signature = _b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())
    return payload + "." + signature


def verify_access_token(token: str) -> bool:
    try:
        payload, signature = token.split(".", 1)
        expected = _b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return False
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return (
            claims.get("iss") == ISSUER
            and claims.get("aud") == ISSUER + "/mcp/"
            and claims.get("sub") == os.environ.get("ORVYN_MCP_OWNER_ID", "")
            and claims.get("scope") == "mcp"
            and int(claims.get("exp", 0)) > int(time.time())
        )
    except Exception:
        return False


def _redirect_allowed(uri: str) -> bool:
    from urllib.parse import urlparse
    parsed = urlparse(uri)
    if parsed.scheme != "https" or not parsed.netloc or parsed.fragment:
        return False
    host = (parsed.hostname or "").lower()
    return host in {
        "oauth-redirect.googleusercontent.com",
        "oauth-redirect-sandbox.googleusercontent.com",
        "oauth-redirect-test.googleusercontent.com",
    }


@router.get("/.well-known/oauth-authorization-server")
async def oauth_metadata():
    return {
        "issuer": ISSUER,
        "authorization_endpoint": ISSUER + "/oauth/authorize",
        "token_endpoint": ISSUER + "/oauth/token",
        "registration_endpoint": ISSUER + "/oauth/register",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "scopes_supported": ["mcp"],
    }


@router.post("/oauth/register")
async def oauth_register(request: Request):
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(400, "invalid_client_metadata")
    redirects = body.get("redirect_uris")
    if not isinstance(redirects, list) or not redirects or not all(
        isinstance(uri, str) and _redirect_allowed(uri) for uri in redirects
    ):
        raise HTTPException(400, "invalid_redirect_uri")
    client_id = "orvyn_" + secrets.token_urlsafe(24)
    name = str(body.get("client_name") or "MCP client")[:100]
    db = _db()
    try:
        db.execute(
            "INSERT INTO oauth_clients(client_id,client_name,redirect_uris,created_at) VALUES(?,?,?,?)",
            (client_id, name, json.dumps(sorted(set(redirects))), int(time.time())),
        )
        db.commit()
    finally:
        db.close()
    return JSONResponse({
        "client_id": client_id,
        "client_name": name,
        "redirect_uris": sorted(set(redirects)),
        "token_endpoint_auth_method": "none",
    }, status_code=201)


@router.get("/oauth/authorize", response_class=HTMLResponse)
async def oauth_authorize(request: Request):
    q = request.query_params
    client_id = q.get("client_id", "")
    redirect_uri = q.get("redirect_uri", "")
    challenge = q.get("code_challenge", "")
    state = q.get("state", "")
    if q.get("response_type") != "code" or q.get("code_challenge_method") != "S256":
        raise HTTPException(400, "unsupported_response_type_or_pkce")
    db = _db()
    try:
        client = db.execute("SELECT * FROM oauth_clients WHERE client_id=?", (client_id,)).fetchone()
    finally:
        db.close()
    if not client or redirect_uri not in json.loads(client["redirect_uris"]):
        raise HTTPException(400, "invalid_client_or_redirect_uri")
    if len(challenge) < 43 or len(challenge) > 128:
        raise HTTPException(400, "invalid_code_challenge")
    action = "/oauth/authorize"
    hidden = "".join(
        f'<input type="hidden" name="{html.escape(k, quote=True)}" value="{html.escape(v, quote=True)}">'
        for k, v in (("client_id", client_id), ("redirect_uri", redirect_uri),
                     ("code_challenge", challenge), ("state", state))
    )
    return HTMLResponse(f"""<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Autoriser ORVYN</title><body style="font:16px system-ui;max-width:440px;margin:12vh auto;padding:24px;background:#101318;color:#f5f5f5">
<h1>Connexion à ORVYN</h1><p><b>{html.escape(client['client_name'])}</b> demande l'accès en lecture à vos archives Telegram indexées dans ORVYN.</p>
<p>Pour confirmer que vous êtes propriétaire de cet espace, saisissez votre clé MCP ORVYN. Elle est vérifiée côté serveur et n'est jamais transmise à Gemini.</p>
<form method="post" action="{action}">{hidden}
<label>Clé d'autorisation<br><input name="approval_secret" type="password" required autocomplete="current-password" style="box-sizing:border-box;width:100%;padding:12px;margin:10px 0;background:#202630;color:white;border:1px solid #596273;border-radius:8px"></label>
<button style="padding:12px 18px;border:0;border-radius:8px;background:#fff;color:#111;font-weight:700">Autoriser l'accès</button></form>
<p style="color:#9ca3af;font-size:13px">Accès limité aux outils de consultation MCP. Vous pouvez fermer cette page pour refuser.</p></body></html>""")


@router.post("/oauth/authorize")
async def oauth_authorize_submit(request: Request):
    raw = (await request.body()).decode("utf-8", "replace")
    form = {k: v[0] for k, v in parse_qs(raw).items() if v}
    client_id = form.get("client_id", "")
    redirect_uri = form.get("redirect_uri", "")
    challenge = form.get("code_challenge", "")
    state = form.get("state", "")
    supplied = form.get("approval_secret", "")
    expected = os.environ.get("ORVYN_MCP_TOKEN", "")
    if not os.environ.get("ORVYN_MCP_OWNER_ID", "").strip():
        raise HTTPException(503, "ORVYN_MCP_OWNER_ID is not configured.")
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(401, "Clé d'autorisation incorrecte.")
    db = _db()
    try:
        client = db.execute("SELECT * FROM oauth_clients WHERE client_id=?", (client_id,)).fetchone()
        if not client or redirect_uri not in json.loads(client["redirect_uris"]):
            raise HTTPException(400, "invalid_client_or_redirect_uri")
        code = secrets.token_urlsafe(40)
        db.execute(
            "INSERT INTO oauth_codes(code_hash,client_id,redirect_uri,code_challenge,state,expires_at) VALUES(?,?,?,?,?,?)",
            (_hash(code), client_id, redirect_uri, challenge, state, int(time.time()) + 300),
        )
        db.commit()
    finally:
        db.close()
    params = {"code": code}
    if state:
        params["state"] = state
    return RedirectResponse(redirect_uri + ("&" if "?" in redirect_uri else "?") + urlencode(params), status_code=302)


@router.post("/oauth/token")
async def oauth_token(request: Request):
    raw = (await request.body()).decode("utf-8", "replace")
    form = {k: v[0] for k, v in parse_qs(raw).items() if v}
    grant = form.get("grant_type", "")
    client_id = form.get("client_id", "")
    db = _db()
    try:
        client = db.execute("SELECT 1 FROM oauth_clients WHERE client_id=?", (client_id,)).fetchone()
        if not client:
            raise HTTPException(401, "invalid_client")
        if grant == "authorization_code":
            code = form.get("code", "")
            redirect_uri = form.get("redirect_uri", "")
            verifier = form.get("code_verifier", "")
            row = db.execute("SELECT * FROM oauth_codes WHERE code_hash=?", (_hash(code),)).fetchone()
            if not row or row["used"] or row["expires_at"] < int(time.time()):
                raise HTTPException(400, "invalid_grant")
            if row["client_id"] != client_id or row["redirect_uri"] != redirect_uri:
                raise HTTPException(400, "invalid_grant")
            if not (43 <= len(verifier) <= 128):
                raise HTTPException(400, "invalid_grant")
            calculated = _b64(hashlib.sha256(verifier.encode()).digest())
            if not hmac.compare_digest(calculated, row["code_challenge"]):
                raise HTTPException(400, "invalid_grant")
            consumed = db.execute(
                "UPDATE oauth_codes SET used=1 WHERE code_hash=? AND used=0 AND expires_at>=?",
                (_hash(code), int(time.time())),
            )
            if consumed.rowcount != 1:
                raise HTTPException(400, "invalid_grant")
            refresh = secrets.token_urlsafe(48)
            db.execute(
                "INSERT INTO oauth_refresh(token_hash,client_id,expires_at) VALUES(?,?,?)",
                (_hash(refresh), client_id, int(time.time()) + REFRESH_TTL),
            )
            db.commit()
            return {
                "access_token": _issue_access(client_id), "token_type": "Bearer",
                "expires_in": ACCESS_TTL, "refresh_token": refresh, "scope": "mcp",
            }
        if grant == "refresh_token":
            refresh = form.get("refresh_token", "")
            row = db.execute("SELECT * FROM oauth_refresh WHERE token_hash=?", (_hash(refresh),)).fetchone()
            if not row or row["revoked"] or row["expires_at"] < int(time.time()) or row["client_id"] != client_id:
                raise HTTPException(400, "invalid_grant")
            consumed = db.execute(
                "UPDATE oauth_refresh SET revoked=1 WHERE token_hash=? AND revoked=0 AND expires_at>=?",
                (_hash(refresh), int(time.time())),
            )
            if consumed.rowcount != 1:
                raise HTTPException(400, "invalid_grant")
            new_refresh = secrets.token_urlsafe(48)
            db.execute(
                "INSERT INTO oauth_refresh(token_hash,client_id,expires_at) VALUES(?,?,?)",
                (_hash(new_refresh), client_id, int(time.time()) + REFRESH_TTL),
            )
            db.commit()
            return {
                "access_token": _issue_access(client_id), "token_type": "Bearer",
                "expires_in": ACCESS_TTL, "refresh_token": new_refresh, "scope": "mcp",
            }
        raise HTTPException(400, "unsupported_grant_type")
    finally:
        db.close()

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from database import get_conn

TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days (works seamlessly for web & mobile apps)
security = HTTPBearer(auto_error=False)


def _get_secret() -> bytes:
    secret = os.getenv("AUTH_SECRET", "").strip()
    if not secret:
        seed = os.getenv("GEMINI_API_KEY", "kriplo-local-dev-secret-2026")
        secret = hashlib.sha256(f"kriplo-auth::{seed}".encode("utf-8")).hexdigest()
    return secret.encode("utf-8")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120_000)
    return f"{salt}:{dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, expected_hex = stored_hash.split(":", 1)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 120_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    pad = "=" * ((4 - len(s) % 4) % 4)
    return base64.urlsafe_b64decode(s + pad)


def create_token(sub: int, role: str, phone: str, provider_id: Optional[int] = None) -> str:
    payload: Dict[str, Any] = {
        "sub": sub,
        "role": role,
        "phone": phone,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    if provider_id is not None:
        payload["provider_id"] = provider_id
    body = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64url_encode(hmac.new(_get_secret(), body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        body, sig = token.split(".", 1)
        expected_sig = _b64url_encode(hmac.new(_get_secret(), body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            return None
        payload = json.loads(_b64url_decode(body).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def get_optional_claims(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[Dict[str, Any]]:
    if not creds or not creds.credentials:
        return None
    return decode_token(creds.credentials)


def require_customer(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Dict[str, Any]:
    if not creds or not creds.credentials:
        raise HTTPException(status_code=401, detail="Please log in to continue.")
    claims = decode_token(creds.credentials)
    if not claims or claims.get("role") != "customer":
        raise HTTPException(status_code=401, detail="Invalid or expired customer session.")
    conn = get_conn()
    row = conn.execute(
        "SELECT id, full_name, phone, city, area, created_at FROM users WHERE id=?",
        (claims["sub"],),
    ).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=401, detail="User account not found.")
    return dict(row)


def require_provider(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Dict[str, Any]:
    if not creds or not creds.credentials:
        raise HTTPException(status_code=401, detail="Provider authentication required.")
    claims = decode_token(creds.credentials)
    if not claims or claims.get("role") != "provider":
        raise HTTPException(status_code=401, detail="Invalid or expired provider session.")
    conn = get_conn()
    row = conn.execute(
        "SELECT id, provider_id, full_name, phone, created_at FROM provider_accounts WHERE id=?",
        (claims["sub"],),
    ).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=401, detail="Provider account not found.")
    return dict(row)

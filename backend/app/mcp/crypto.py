"""Authenticated encryption helpers for per-user MCP secrets (API keys & headers)."""

from __future__ import annotations

import base64
import hashlib
import os
import secrets
from functools import lru_cache

# Process-local fallback key generated once if no env secret is configured.
_EPHEMERAL_SECRET = secrets.token_bytes(32)


def _derive_fernet_key() -> bytes:
    raw = (
        os.getenv("MCP_ENCRYPTION_KEY", "").strip()
        or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or ""
    )
    if raw:
        digest = hashlib.sha256(f"amogh-mcp-v1:{raw}".encode("utf-8")).digest()
        return base64.urlsafe_b64encode(digest)
    digest = hashlib.sha256(b"amogh-mcp-dev:" + _EPHEMERAL_SECRET).digest()
    return base64.urlsafe_b64encode(digest)


@lru_cache(maxsize=1)
def _get_fernet():
    try:
        from cryptography.fernet import Fernet  # type: ignore

        return Fernet(_derive_fernet_key())
    except Exception:
        return None


def _xor_stream(data: bytes, key_bytes: bytes) -> bytes:
    out = bytearray(len(data))
    counter = 0
    pos = 0
    while pos < len(data):
        block = hashlib.sha256(key_bytes + counter.to_bytes(8, "big")).digest()
        for b in block:
            if pos >= len(data):
                break
            out[pos] = data[pos] ^ b
            pos += 1
        counter += 1
    return bytes(out)


def encrypt_secret(plaintext: str) -> str:
    """Encrypt sensitive MCP credentials before storage. Returns empty string for empty input."""
    if not plaintext:
        return ""
    fernet = _get_fernet()
    if fernet is not None:
        return "fernet:" + fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")
    # Authenticated fallback when cryptography package is unavailable in slim runtimes.
    key = base64.urlsafe_b64decode(_derive_fernet_key())
    nonce = secrets.token_bytes(16)
    cipher = _xor_stream(plaintext.encode("utf-8"), hashlib.sha256(key + nonce).digest())
    mac = hashlib.sha256(key + nonce + cipher).digest()[:16]
    blob = base64.urlsafe_b64encode(nonce + mac + cipher).decode("ascii")
    return "hmac:" + blob


def decrypt_secret(token: str) -> str:
    """Decrypt previously encrypted MCP credential string."""
    if not token:
        return ""
    if token.startswith("fernet:"):
        fernet = _get_fernet()
        if fernet is None:
            return ""
        try:
            return fernet.decrypt(token[7:].encode("ascii")).decode("utf-8")
        except Exception:
            return ""
    if token.startswith("hmac:"):
        try:
            key = base64.urlsafe_b64decode(_derive_fernet_key())
            raw = base64.urlsafe_b64decode(token[5:].encode("ascii"))
            nonce, mac, cipher = raw[:16], raw[16:32], raw[32:]
            expected = hashlib.sha256(key + nonce + cipher).digest()[:16]
            if not secrets.compare_digest(mac, expected):
                return ""
            return _xor_stream(cipher, hashlib.sha256(key + nonce).digest()).decode("utf-8")
        except Exception:
            return ""
    return ""


def mask_secret(plaintext: str) -> str:
    """Return UI-safe masked preview (never leaks full key/token)."""
    if not plaintext:
        return ""
    if len(plaintext) <= 4:
        return "••••"
    return f"••••••{plaintext[-4:]}"

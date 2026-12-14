import base64
import hashlib
import hmac
import os
import re
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Deque, Dict, Optional, Tuple

import jwt
from fastapi import HTTPException, Request, status

from app.core.config import get_settings

# GSTIN 15-character pattern: 2-digit state code + 10-char PAN + entity code + 'Z' + check digit
GSTIN_REGEX = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
GSTIN_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

INDIAN_STATES = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
    "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
    "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
    "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
    "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra",
    "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
    "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands",
    "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
}


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return f"pbkdf2_sha256$310000${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        algo, iter_str, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_access_token(user_id: str, email: str, expires_hours: int = 24) -> str:
    """Create a signed HS256 JWT for local authentication mode."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=expires_hours)).timestamp()),
        "iss": "finpilot-local",
    }
    return jwt.encode(payload, settings.APP_SECRET_KEY, algorithm="HS256")


def decode_jwt_token(token: str) -> Dict[str, Any]:
    """Decode and verify either a Supabase JWT or a local FinPilot JWT."""
    settings = get_settings()
    # Try Supabase JWT secret first if configured
    if settings.SUPABASE_JWT_SECRET.strip():
        try:
            return jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET.strip(),
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
        except jwt.PyJWTError:
            pass

    # Try local FinPilot secret
    try:
        return jwt.decode(
            token,
            settings.APP_SECRET_KEY,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials.",
        )


def validate_gstin(gstin: Optional[str]) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Validate Indian GSTIN format and mod-36 check digit.
    Returns (is_valid, state_name, error_reason).
    Note: This validates format and checksum only; it does NOT verify live GSTN registration.
    """
    if not gstin or not gstin.strip():
        return False, None, "GSTIN is missing."
    cleaned = gstin.strip().upper()
    if len(cleaned) != 15:
        return False, None, f"GSTIN must be 15 characters (found {len(cleaned)})."
    if not GSTIN_REGEX.match(cleaned):
        return False, None, "GSTIN does not match the official 15-character structure."

    state_code = cleaned[:2]
    state_name = INDIAN_STATES.get(state_code)
    if not state_name:
        return False, None, f"Unknown Indian state code '{state_code}' in GSTIN."

    # Checksum validation (Luhn mod-36 variant used by GSTN)
    total = 0
    for idx, ch in enumerate(cleaned[:14]):
        val = GSTIN_CHARSET.index(ch)
        factor = 1 if idx % 2 == 0 else 2
        product = val * factor
        quotient, remainder = divmod(product, 36)
        total += quotient + remainder
    expected_check_idx = (36 - (total % 36)) % 36
    expected_char = GSTIN_CHARSET[expected_check_idx]
    if cleaned[14] != expected_char:
        return False, state_name, f"GSTIN checksum digit mismatch (expected '{expected_char}', got '{cleaned[14]}')."

    return True, state_name, None


class InMemoryRateLimiter:
    """Simple sliding-window rate limiter per client IP and route bucket."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)

    def check(self, request: Request, bucket: str = "default", limit: Optional[int] = None) -> None:
        max_req = limit or self.max_requests
        client_ip = request.client.host if request.client else "unknown"
        key = f"{bucket}:{client_ip}"
        now = time.monotonic()
        dq = self._hits[key]
        cutoff = now - self.window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= max_req:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment and try again.",
            )
        dq.append(now)


rate_limiter = InMemoryRateLimiter(max_requests=180, window_seconds=60)

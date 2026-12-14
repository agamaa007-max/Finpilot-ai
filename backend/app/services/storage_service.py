from dataclasses import dataclass
from pathlib import Path
from typing import Optional
import httpx

from app.core.config import get_settings


@dataclass
class StoredDocument:
    backend: str  # "local" | "supabase"
    location: str  # local file path or "supabase://<bucket>/<object_key>"


def save_document(
    *,
    business_id: str,
    folder: str,
    stored_filename: str,
    content: bytes,
    mime_type: str,
) -> StoredDocument:
    """
    Persist an uploaded invoice or receipt.
    Uses Supabase Storage when SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET
    are configured; otherwise falls back cleanly to local disk storage.
    """
    settings = get_settings()

    if settings.is_supabase_storage_configured:
        bucket = settings.SUPABASE_STORAGE_BUCKET.strip()
        object_key = f"{business_id}/{folder}/{stored_filename}"
        url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{bucket}/{object_key}"
        headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY.strip()}",
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY.strip(),
            "Content-Type": mime_type or "application/octet-stream",
            "x-upsert": "false",
        }
        resp = httpx.post(url, headers=headers, content=content, timeout=20.0)
        if resp.status_code >= 400:
            raise RuntimeError(f"Supabase Storage upload failed ({resp.status_code}).")
        return StoredDocument(backend="supabase", location=f"supabase://{bucket}/{object_key}")

    # Local filesystem storage (development default)
    target_dir = settings.upload_path / business_id / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    dest = target_dir / stored_filename
    dest.write_bytes(content)
    return StoredDocument(backend="local", location=str(dest))


def read_document_bytes(location: str) -> Optional[bytes]:
    """
    Retrieve bytes for an existing document from either Supabase Storage or local disk.
    Preserves compatibility with previously saved local file paths.
    """
    if not location:
        return None

    if location.startswith("supabase://"):
        settings = get_settings()
        if not settings.is_supabase_storage_configured:
            return None
        rest = location[len("supabase://"):]
        if "/" not in rest:
            return None
        bucket, object_key = rest.split("/", 1)
        url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{bucket}/{object_key}"
        headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY.strip()}",
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY.strip(),
        }
        resp = httpx.get(url, headers=headers, timeout=20.0)
        if resp.status_code >= 400:
            return None
        return resp.content

    p = Path(location)
    if not p.exists() or not p.is_file():
        return None
    return p.read_bytes()

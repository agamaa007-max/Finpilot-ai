from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.models.entities import AuditLog, Notification


def record_audit(
    db: Session,
    *,
    business_id: Optional[str],
    user_id: Optional[str],
    entity_type: str,
    entity_id: Optional[str],
    action: str,
    details: Optional[Dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> AuditLog:
    entry = AuditLog(
        business_id=business_id,
        user_id=user_id,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None,
        action=action,
        details_json=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    return entry


def create_notification(
    db: Session,
    *,
    business_id: str,
    title: str,
    message: str,
    severity: str = "info",
    link: Optional[str] = None,
    user_id: Optional[str] = None,
) -> Notification:
    notif = Notification(
        business_id=business_id,
        user_id=user_id,
        title=title,
        message=message,
        severity=severity,
        link=link,
    )
    db.add(notif)
    return notif

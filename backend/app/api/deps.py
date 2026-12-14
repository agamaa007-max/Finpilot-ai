from dataclasses import dataclass
from typing import Callable, Optional, Tuple

import httpx
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import decode_jwt_token
from app.database.session import get_db
from app.models.entities import Business, BusinessMember, Profile

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class BusinessContext:
    user: Profile
    business: Business
    member: BusinessMember


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Profile:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )

    token = credentials.credentials
    settings = get_settings()
    payload = None

    # Attempt JWT decode (local or Supabase JWT secret)
    try:
        payload = decode_jwt_token(token)
    except HTTPException as jwt_exc:
        # If Supabase is configured without JWT secret, verify via Supabase Auth API
        if settings.is_supabase_configured:
            try:
                resp = httpx.get(
                    f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "apikey": settings.SUPABASE_ANON_KEY,
                    },
                    timeout=8.0,
                )
                if resp.status_code == 200:
                    sb_user = resp.json()
                    payload = {
                        "sub": sb_user.get("id"),
                        "email": sb_user.get("email"),
                        "user_metadata": sb_user.get("user_metadata", {}),
                    }
            except httpx.HTTPError:
                pass
        if not payload:
            raise jwt_exc

    user_id = payload.get("sub")
    email = payload.get("email")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token payload.",
        )

    user = db.query(Profile).filter(Profile.id == user_id).first()
    if not user and email:
        # Provision profile automatically for newly authenticated Supabase users
        user = db.query(Profile).filter(Profile.email == email.lower()).first()
        if not user:
            meta = payload.get("user_metadata") or {}
            user = Profile(
                id=user_id,
                email=email.lower(),
                full_name=meta.get("full_name") or email.split("@")[0],
                phone=meta.get("phone"),
            )
            db.add(user)
            db.commit()
            db.refresh(user)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User profile not found.",
        )
    return user


def get_business_context(
    x_business_id: Optional[str] = Header(default=None, alias="X-Business-Id"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BusinessContext:
    """
    Resolve and verify tenant isolation.
    Never trusts X-Business-Id without confirming an active BusinessMember record.
    """
    if x_business_id:
        member = (
            db.query(BusinessMember)
            .filter(
                BusinessMember.business_id == x_business_id,
                BusinessMember.user_id == current_user.id,
                BusinessMember.status == "active",
            )
            .first()
        )
        if not member:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: you do not belong to the requested business workspace.",
            )
        business = db.query(Business).filter(Business.id == x_business_id).first()
    else:
        member = (
            db.query(BusinessMember)
            .filter(
                BusinessMember.user_id == current_user.id,
                BusinessMember.status == "active",
            )
            .order_by(BusinessMember.created_at.asc())
            .first()
        )
        if not member:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No business workspace found. Please complete business onboarding.",
            )
        business = db.query(Business).filter(Business.id == member.business_id).first()

    if not business:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business workspace not found.")

    return BusinessContext(user=current_user, business=business, member=member)


def require_roles(*allowed_roles: str) -> Callable[[BusinessContext], BusinessContext]:
    """Dependency factory enforcing backend RBAC."""
    def _checker(ctx: BusinessContext = Depends(get_business_context)) -> BusinessContext:
        if ctx.member.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Role '{ctx.member.role}' cannot perform this action.",
            )
        return ctx

    return _checker


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"

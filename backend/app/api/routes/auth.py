from typing import List
import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    hash_password,
    rate_limiter,
    verify_password,
)
from app.database.session import get_db
from app.models.entities import Business, BusinessMember, Profile
from app.schemas.schemas import (
    AuthResponse,
    BusinessSummaryOut,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileOut,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.services.audit_service import record_audit
from app.services.demo_seed import DEMO_USER_ID, ensure_demo_workspace

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _user_businesses(db: Session, user_id: str) -> List[BusinessSummaryOut]:
    rows = (
        db.query(Business, BusinessMember)
        .join(BusinessMember, BusinessMember.business_id == Business.id)
        .filter(BusinessMember.user_id == user_id, BusinessMember.status == "active")
        .order_by(Business.created_at.asc())
        .all()
    )
    return [
        BusinessSummaryOut(
            id=biz.id,
            name=biz.name,
            business_email=biz.business_email,
            phone=biz.phone,
            gstin=biz.gstin,
            business_type=biz.business_type,
            industry=biz.industry,
            address=biz.address,
            financial_year=biz.financial_year,
            default_currency=biz.default_currency,
            is_demo=biz.is_demo,
            role=member.role,
            created_at=biz.created_at,
        )
        for biz, member in rows
    ]


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    rate_limiter.check(request, bucket="auth_register", limit=20)
    settings = get_settings()
    email_norm = payload.email.strip().lower()

    existing = db.query(Profile).filter(Profile.email == email_norm).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    if settings.is_supabase_configured:
        try:
            resp = httpx.post(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/signup",
                headers={
                    "apikey": settings.SUPABASE_ANON_KEY,
                    "Content-Type": "application/json",
                },
                json={
                    "email": email_norm,
                    "password": payload.password,
                    "data": {"full_name": payload.full_name, "phone": payload.phone},
                },
                timeout=10.0,
            )
            data = resp.json()
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=data.get("msg") or data.get("error_description") or "Supabase signup failed.",
                )
            sb_user = data.get("user") or {}
            user_id = sb_user.get("id")
            if not user_id:
                raise HTTPException(status_code=400, detail="Supabase did not return a user ID.")
            profile = Profile(
                id=user_id,
                email=email_norm,
                full_name=payload.full_name.strip(),
                phone=payload.phone,
            )
            db.add(profile)
            record_audit(
                db,
                business_id=None,
                user_id=profile.id,
                entity_type="profile",
                entity_id=profile.id,
                action="user_registered_supabase",
                ip_address=get_client_ip(request),
            )
            db.commit()
            db.refresh(profile)

            access_token = data.get("access_token")
            if not access_token:
                # Email confirmation may be enabled in Supabase project
                access_token = create_access_token(profile.id, profile.email)

            return AuthResponse(
                access_token=access_token,
                auth_mode="supabase",
                user=ProfileOut.model_validate(profile),
                businesses=[],
            )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Unable to reach Supabase Auth: {exc}")

    # Local database-backed authentication fallback
    profile = Profile(
        email=email_norm,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
    )
    db.add(profile)
    db.flush()
    record_audit(
        db,
        business_id=None,
        user_id=profile.id,
        entity_type="profile",
        entity_id=profile.id,
        action="user_registered_local",
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(profile)

    token = create_access_token(profile.id, profile.email)
    return AuthResponse(
        access_token=token,
        auth_mode="local",
        user=ProfileOut.model_validate(profile),
        businesses=[],
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    rate_limiter.check(request, bucket="auth_login", limit=30)
    settings = get_settings()
    email_norm = payload.email.strip().lower()

    if settings.is_supabase_configured:
        try:
            resp = httpx.post(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/token?grant_type=password",
                headers={
                    "apikey": settings.SUPABASE_ANON_KEY,
                    "Content-Type": "application/json",
                },
                json={"email": email_norm, "password": payload.password},
                timeout=10.0,
            )
            data = resp.json()
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=data.get("error_description") or data.get("msg") or "Invalid email or password.",
                )
            sb_user = data.get("user") or {}
            user_id = sb_user.get("id")
            profile = db.query(Profile).filter(Profile.id == user_id).first()
            if not profile:
                meta = sb_user.get("user_metadata") or {}
                profile = Profile(
                    id=user_id,
                    email=email_norm,
                    full_name=meta.get("full_name") or email_norm.split("@")[0],
                    phone=meta.get("phone"),
                )
                db.add(profile)
                db.commit()
                db.refresh(profile)

            return AuthResponse(
                access_token=data["access_token"],
                auth_mode="supabase",
                user=ProfileOut.model_validate(profile),
                businesses=_user_businesses(db, profile.id),
            )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Unable to reach Supabase Auth: {exc}")

    # Local database-backed login
    user = db.query(Profile).filter(Profile.email == email_norm).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    record_audit(
        db,
        business_id=None,
        user_id=user.id,
        entity_type="profile",
        entity_id=user.id,
        action="user_login",
        ip_address=get_client_ip(request),
    )
    db.commit()

    token = create_access_token(user.id, user.email)
    return AuthResponse(
        access_token=token,
        auth_mode="local",
        user=ProfileOut.model_validate(user),
        businesses=_user_businesses(db, user.id),
    )


@router.post("/demo", response_model=AuthResponse)
def enter_demo_workspace(request: Request, db: Session = Depends(get_db)):
    """
    Sign into the clearly labeled, isolated Demo Workspace (is_demo=True).
    Never mixes sample data with real customer businesses.
    """
    rate_limiter.check(request, bucket="auth_demo", limit=30)
    demo_biz = ensure_demo_workspace(db)
    demo_user = db.query(Profile).filter(Profile.id == DEMO_USER_ID).first()
    if not demo_user:
        raise HTTPException(status_code=500, detail="Demo user could not be initialized.")

    token = create_access_token(demo_user.id, demo_user.email, expires_hours=12)
    return AuthResponse(
        access_token=token,
        auth_mode="demo",
        user=ProfileOut.model_validate(demo_user),
        businesses=[
            BusinessSummaryOut(
                id=demo_biz.id,
                name=demo_biz.name,
                business_email=demo_biz.business_email,
                phone=demo_biz.phone,
                gstin=demo_biz.gstin,
                business_type=demo_biz.business_type,
                industry=demo_biz.industry,
                address=demo_biz.address,
                financial_year=demo_biz.financial_year,
                default_currency=demo_biz.default_currency,
                is_demo=True,
                role="Owner",
                created_at=demo_biz.created_at,
            )
        ],
    )


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    rate_limiter.check(request, bucket="auth_reset", limit=10)
    settings = get_settings()
    email_norm = payload.email.strip().lower()

    if settings.is_supabase_configured:
        try:
            httpx.post(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/recover",
                headers={"apikey": settings.SUPABASE_ANON_KEY, "Content-Type": "application/json"},
                json={"email": email_norm},
                timeout=10.0,
            )
        except httpx.HTTPError:
            pass
        return {
            "message": "If an account exists for that email, a password reset link has been sent via Supabase Auth."
        }

    user = db.query(Profile).filter(Profile.email == email_norm).first()
    dev_reset_token = None
    if user:
        dev_reset_token = create_access_token(user.id, user.email, expires_hours=1)
        record_audit(
            db,
            business_id=None,
            user_id=user.id,
            entity_type="profile",
            entity_id=user.id,
            action="password_reset_requested",
            ip_address=get_client_ip(request),
        )
        db.commit()

    resp = {
        "message": "If an account exists for that email, reset instructions have been generated.",
    }
    if settings.APP_ENV == "development" and dev_reset_token:
        resp["dev_reset_token"] = dev_reset_token
    return resp


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    try:
        decoded = jwt.decode(payload.token, settings.APP_SECRET_KEY, algorithms=["HS256"])
        user_id = decoded.get("sub")
    except jwt.PyJWTError:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token.")

    user = db.query(Profile).filter(Profile.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    user.password_hash = hash_password(payload.new_password)
    record_audit(
        db,
        business_id=None,
        user_id=user.id,
        entity_type="profile",
        entity_id=user.id,
        action="password_reset_completed",
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Password updated successfully. You can now sign in."}


@router.get("/me", response_model=ProfileOut)
def get_me(current_user: Profile = Depends(get_current_user)):
    return ProfileOut.model_validate(current_user)


@router.patch("/me", response_model=ProfileOut)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    db.commit()
    db.refresh(current_user)
    return ProfileOut.model_validate(current_user)

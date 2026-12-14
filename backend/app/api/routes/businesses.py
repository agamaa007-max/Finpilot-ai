import secrets
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    BusinessContext,
    get_business_context,
    get_client_ip,
    get_current_user,
    require_roles,
)
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, validate_gstin
from app.database.session import get_db
from app.models.entities import (
    AuditLog,
    Business,
    BusinessMember,
    BusinessSettings,
    Expense,
    Invoice,
    Notification,
    Profile,
    Supplier,
)
from app.schemas.schemas import (
    BusinessCreateRequest,
    BusinessSettingsOut,
    BusinessSettingsUpdate,
    BusinessSummaryOut,
    BusinessUpdateRequest,
    TeamMemberAddRequest,
    TeamMemberOut,
    TeamMemberRoleUpdate,
)
from app.services.audit_service import record_audit

router = APIRouter(prefix="/businesses", tags=["Businesses & Settings"])


@router.get("", response_model=List[BusinessSummaryOut])
def list_my_businesses(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Business, BusinessMember)
        .join(BusinessMember, BusinessMember.business_id == Business.id)
        .filter(BusinessMember.user_id == current_user.id, BusinessMember.status == "active")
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


@router.post("", response_model=BusinessSummaryOut, status_code=status.HTTP_201_CREATED)
def create_business(
    payload: BusinessCreateRequest,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    gstin_clean = payload.gstin.strip().upper() if payload.gstin and payload.gstin.strip() else None
    if gstin_clean:
        ok, _, err = validate_gstin(gstin_clean)
        if not ok:
            raise HTTPException(status_code=422, detail=f"Invalid GSTIN: {err}")

    biz = Business(
        name=payload.name.strip(),
        business_email=payload.business_email,
        phone=payload.phone,
        gstin=gstin_clean,
        business_type=payload.business_type,
        industry=payload.industry,
        address=payload.address,
        financial_year=payload.financial_year,
        default_currency=payload.default_currency,
        is_demo=False,
        created_by=current_user.id,
    )
    db.add(biz)
    db.flush()

    member = BusinessMember(
        business_id=biz.id,
        user_id=current_user.id,
        role="Owner",
        status="active",
    )
    db.add(member)
    db.add(BusinessSettings(business_id=biz.id))

    record_audit(
        db,
        business_id=biz.id,
        user_id=current_user.id,
        entity_type="business",
        entity_id=biz.id,
        action="business_created",
        details={"name": biz.name, "gstin": biz.gstin},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(biz)

    return BusinessSummaryOut(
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
        role="Owner",
        created_at=biz.created_at,
    )


@router.get("/current", response_model=BusinessSummaryOut)
def get_current_business(ctx: BusinessContext = Depends(get_business_context)):
    biz = ctx.business
    return BusinessSummaryOut(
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
        role=ctx.member.role,
        created_at=biz.created_at,
    )


@router.patch("/current", response_model=BusinessSummaryOut)
def update_current_business(
    payload: BusinessUpdateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin")),
    db: Session = Depends(get_db),
):
    biz = ctx.business
    data = payload.model_dump(exclude_unset=True)
    if "gstin" in data and data["gstin"]:
        cleaned = data["gstin"].strip().upper()
        ok, _, err = validate_gstin(cleaned)
        if not ok:
            raise HTTPException(status_code=422, detail=f"Invalid GSTIN: {err}")
        data["gstin"] = cleaned

    for k, v in data.items():
        setattr(biz, k, v)

    record_audit(
        db,
        business_id=biz.id,
        user_id=ctx.user.id,
        entity_type="business",
        entity_id=biz.id,
        action="business_updated",
        details=data,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(biz)
    return BusinessSummaryOut(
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
        role=ctx.member.role,
        created_at=biz.created_at,
    )


@router.get("/team", response_model=List[TeamMemberOut])
def list_team(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(BusinessMember, Profile)
        .join(Profile, Profile.id == BusinessMember.user_id)
        .filter(BusinessMember.business_id == ctx.business.id)
        .order_by(BusinessMember.created_at.asc())
        .all()
    )
    return [
        TeamMemberOut(
            id=m.id,
            user_id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=m.role,
            status=m.status,
            created_at=m.created_at,
        )
        for m, u in rows
    ]


@router.post("/team", response_model=TeamMemberOut, status_code=status.HTTP_201_CREATED)
def add_team_member(
    payload: TeamMemberAddRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin")),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    email_norm = payload.email.strip().lower()
    user = db.query(Profile).filter(Profile.email == email_norm).first()
    newly_invited = False
    if not user:
        newly_invited = True
        # Assign a high-entropy random password so no predictable temporary password ever exists
        user = Profile(
            email=email_norm,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            full_name=payload.full_name.strip(),
        )
        db.add(user)
        db.flush()

    existing = (
        db.query(BusinessMember)
        .filter(BusinessMember.business_id == ctx.business.id, BusinessMember.user_id == user.id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="User is already a member of this business.")

    member = BusinessMember(
        business_id=ctx.business.id,
        user_id=user.id,
        role=payload.role,
        status="active",
    )
    db.add(member)
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="business_member",
        entity_id=user.id,
        action="member_added",
        details={"email": email_norm, "role": payload.role, "invited_new_profile": newly_invited},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(member)

    dev_invite_token = None
    if newly_invited and settings.APP_ENV.strip().lower() != "production":
        # Provided only in non-production development mode so invited users can set a password via /reset-password
        dev_invite_token = create_access_token(user.id, user.email, expires_hours=48)

    return TeamMemberOut(
        id=member.id,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=member.role,
        status=member.status,
        invite_pending=newly_invited,
        dev_invite_token=dev_invite_token,
        created_at=member.created_at,
    )


@router.patch("/team/{member_id}", response_model=TeamMemberOut)
def update_team_member_role(
    member_id: str,
    payload: TeamMemberRoleUpdate,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin")),
    db: Session = Depends(get_db),
):
    member = (
        db.query(BusinessMember)
        .filter(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business.id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found.")
    if member.role == "Owner" and ctx.member.role != "Owner":
        raise HTTPException(status_code=403, detail="Only an Owner can modify another Owner's role.")

    old_role = member.role
    member.role = payload.role
    user = db.query(Profile).filter(Profile.id == member.user_id).first()
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="business_member",
        entity_id=member.id,
        action="member_role_updated",
        details={"old_role": old_role, "new_role": payload.role},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return TeamMemberOut(
        id=member.id,
        user_id=member.user_id,
        email=user.email if user else "",
        full_name=user.full_name if user else "",
        role=member.role,
        status=member.status,
        created_at=member.created_at,
    )


@router.delete("/team/{member_id}")
def remove_team_member(
    member_id: str,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin")),
    db: Session = Depends(get_db),
):
    member = (
        db.query(BusinessMember)
        .filter(BusinessMember.id == member_id, BusinessMember.business_id == ctx.business.id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found.")
    if member.user_id == ctx.user.id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself from the workspace.")
    if member.role == "Owner":
        raise HTTPException(status_code=403, detail="Workspace Owner cannot be removed.")

    db.delete(member)
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="business_member",
        entity_id=member_id,
        action="member_removed",
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Member removed."}


@router.get("/settings", response_model=BusinessSettingsOut)
def get_business_settings(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    bs = db.query(BusinessSettings).filter(BusinessSettings.business_id == ctx.business.id).first()
    if not bs:
        bs = BusinessSettings(business_id=ctx.business.id)
        db.add(bs)
        db.commit()
        db.refresh(bs)
    return BusinessSettingsOut.model_validate(bs)


@router.patch("/settings", response_model=BusinessSettingsOut)
def update_business_settings(
    payload: BusinessSettingsUpdate,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager")),
    db: Session = Depends(get_db),
):
    bs = db.query(BusinessSettings).filter(BusinessSettings.business_id == ctx.business.id).first()
    if not bs:
        bs = BusinessSettings(business_id=ctx.business.id)
        db.add(bs)
        db.flush()

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(bs, k, v)
    db.commit()
    db.refresh(bs)
    return BusinessSettingsOut.model_validate(bs)


@router.get("/integrations-status")
def integrations_status(ctx: BusinessContext = Depends(get_business_context)):
    settings = get_settings()
    return {
        "database_engine": "PostgreSQL (Supabase)" if settings.is_postgres else "SQLite (Local Development)",
        "supabase_auth_configured": settings.is_supabase_configured,
        "supabase_storage_configured": settings.is_supabase_storage_configured,
        "openai_configured": settings.is_openai_configured,
        "openai_model": settings.OPENAI_MODEL if settings.is_openai_configured else None,
        "gstn_live_api_configured": False,
        "workspace_is_demo": ctx.business.is_demo,
    }


@router.get("/audit-logs")
def get_audit_logs(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.business_id == ctx.business.id)
        .order_by(AuditLog.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": l.id,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "action": l.action,
            "details": l.details_json,
            "ip_address": l.ip_address,
            "created_at": l.created_at,
        }
        for l in logs
    ]


@router.get("/notifications")
def list_notifications(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    items = (
        db.query(Notification)
        .filter(Notification.business_id == ctx.business.id)
        .order_by(Notification.created_at.desc())
        .limit(30)
        .all()
    )
    return [
        {
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "severity": n.severity,
            "is_read": n.is_read,
            "link": n.link,
            "created_at": n.created_at,
        }
        for n in items
    ]


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    n = (
        db.query(Notification)
        .filter(Notification.id == notif_id, Notification.business_id == ctx.business.id)
        .first()
    )
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"ok": True}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.business_id == ctx.business.id, Notification.is_read == False
    ).update({"is_read": True})
    db.commit()
    return {"ok": True}


@router.get("/search")
def global_search(
    q: str = Query(min_length=1, max_length=100),
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    term = f"%{q.strip()}%"
    invs = (
        db.query(Invoice)
        .filter(
            Invoice.business_id == ctx.business.id,
            (Invoice.invoice_number.ilike(term))
            | (Invoice.vendor_name.ilike(term))
            | (Invoice.buyer_name.ilike(term)),
        )
        .limit(5)
        .all()
    )
    exps = (
        db.query(Expense)
        .filter(
            Expense.business_id == ctx.business.id,
            (Expense.title.ilike(term)) | (Expense.vendor_name.ilike(term)) | (Expense.category.ilike(term)),
        )
        .limit(5)
        .all()
    )
    sups = (
        db.query(Supplier)
        .filter(
            Supplier.business_id == ctx.business.id,
            (Supplier.supplier_name.ilike(term)) | (Supplier.company_name.ilike(term)) | (Supplier.gstin.ilike(term)),
        )
        .limit(5)
        .all()
    )
    return {
        "invoices": [
            {
                "id": i.id,
                "label": f"{i.invoice_number or 'Draft'} — {i.vendor_name or i.buyer_name or 'Unknown'}",
                "amount": float(i.grand_total or 0),
                "link": "/app/invoices",
            }
            for i in invs
        ],
        "expenses": [
            {
                "id": e.id,
                "label": f"{e.title} ({e.category})",
                "amount": float(e.total_amount or 0),
                "link": "/app/expenses",
            }
            for e in exps
        ],
        "suppliers": [
            {
                "id": s.id,
                "label": s.company_name or s.supplier_name,
                "gstin": s.gstin,
                "link": "/app/suppliers",
            }
            for s in sups
        ],
    }

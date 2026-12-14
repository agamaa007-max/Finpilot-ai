import tempfile
import uuid
from collections import defaultdict
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context, get_client_ip, require_roles
from app.core.config import get_settings
from app.database.session import get_db
from app.models.entities import Expense
from app.schemas.schemas import (
    EXPENSE_CATEGORIES,
    ExpenseCreateRequest,
    ExpenseOut,
    ExpenseUpdateRequest,
)
from app.services.ai_service import categorize_expense_with_openai, extract_text_from_file
from app.services.audit_service import record_audit
from app.services.storage_service import save_document

router = APIRouter(prefix="/expenses", tags=["Expenses"])


def _to_out(e: Expense) -> ExpenseOut:
    return ExpenseOut(
        id=e.id,
        business_id=e.business_id,
        supplier_id=e.supplier_id,
        title=e.title,
        vendor_name=e.vendor_name,
        category=e.category,
        amount=float(e.amount),
        tax_amount=float(e.tax_amount),
        total_amount=float(e.total_amount),
        expense_date=e.expense_date,
        payment_method=e.payment_method,
        status=e.status,
        notes=e.notes,
        receipt_name=e.receipt_name,
        ai_categorized=e.ai_categorized,
        ai_confidence=float(e.ai_confidence) if e.ai_confidence is not None else None,
        created_at=e.created_at,
    )


@router.get("/categories")
def list_expense_categories():
    return EXPENSE_CATEGORIES


@router.get("")
def list_expenses(
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    q = db.query(Expense).filter(Expense.business_id == ctx.business.id)
    if category and category != "All":
        q = q.filter(Expense.category == category)
    if status_filter and status_filter != "All":
        q = q.filter(Expense.status == status_filter)
    if start_date:
        q = q.filter(Expense.expense_date >= start_date)
    if end_date:
        q = q.filter(Expense.expense_date <= end_date)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter((Expense.title.ilike(term)) | (Expense.vendor_name.ilike(term)) | (Expense.notes.ilike(term)))

    rows = q.order_by(Expense.expense_date.desc(), Expense.created_at.desc()).all()

    cat_summary: Dict[str, float] = defaultdict(float)
    month_summary: Dict[str, float] = defaultdict(float)
    total_sum = 0.0
    for r in rows:
        amt = float(r.total_amount)
        if r.status != "Rejected":
            total_sum += amt
            cat_summary[r.category] += amt
            month_summary[r.expense_date.strftime("%b %Y")] += amt

    return {
        "items": [_to_out(r) for r in rows],
        "summary": {
            "count": len(rows),
            "total_amount": round(total_sum, 2),
            "by_category": [{"category": k, "total": round(v, 2)} for k, v in sorted(cat_summary.items(), key=lambda x: -x[1])],
            "by_month": [{"month": k, "total": round(v, 2)} for k, v in month_summary.items()],
        },
    }


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreateRequest,
    request: Request,
    auto_categorize: bool = Query(default=False),
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    chosen_category = payload.category
    ai_cat = False
    ai_conf = None

    if auto_categorize or chosen_category == "Auto":
        res = categorize_expense_with_openai(
            title=payload.title, vendor_name=payload.vendor_name, notes=payload.notes
        )
        if res.get("data") and res["data"].get("category") in EXPENSE_CATEGORIES:
            chosen_category = res["data"]["category"]
            ai_cat = True
            ai_conf = Decimal(str(round(float(res["data"].get("confidence") or 0.8), 3)))
        elif chosen_category == "Auto":
            chosen_category = "Other expenses"

    total = payload.total_amount if payload.total_amount is not None else (payload.amount + payload.tax_amount)

    exp = Expense(
        business_id=ctx.business.id,
        supplier_id=payload.supplier_id,
        title=payload.title.strip(),
        vendor_name=payload.vendor_name,
        category=chosen_category,
        amount=Decimal(str(round(payload.amount, 2))),
        tax_amount=Decimal(str(round(payload.tax_amount, 2))),
        total_amount=Decimal(str(round(total, 2))),
        expense_date=payload.expense_date,
        payment_method=payload.payment_method,
        status="Pending",
        notes=payload.notes,
        ai_categorized=ai_cat,
        ai_confidence=ai_conf,
        created_by=ctx.user.id,
    )
    db.add(exp)
    db.flush()

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="expense",
        entity_id=exp.id,
        action="expense_created",
        details={"title": exp.title, "category": exp.category, "total": float(exp.total_amount)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(exp)
    return _to_out(exp)


@router.post("/upload-receipt")
async def upload_expense_receipt(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    orig_name = Path(file.filename or "receipt").name
    ext = Path(orig_name).suffix.lower()
    if ext not in {".pdf", ".jpg", ".jpeg", ".png"}:
        raise HTTPException(status_code=415, detail="Upload a PDF, JPG, or PNG receipt.")

    content = await file.read()
    if not content or len(content) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Invalid or oversized receipt file.")

    stored = save_document(
        business_id=ctx.business.id,
        folder="receipts",
        stored_filename=f"{uuid.uuid4()}{ext}",
        content=content,
        mime_type=file.content_type or "application/octet-stream",
    )

    mime = file.content_type or "application/octet-stream"
    temp_file_path: Optional[Path] = None
    try:
        if stored.backend == "local":
            processing_path = Path(stored.location)
        else:
            with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
                tmp.write(content)
                temp_file_path = Path(tmp.name)
            processing_path = temp_file_path
        receipt_text, _ = extract_text_from_file(processing_path, mime)
    finally:
        if temp_file_path and temp_file_path.exists():
            temp_file_path.unlink(missing_ok=True)

    ai_res = categorize_expense_with_openai(
        title=title or orig_name,
        vendor_name=None,
        notes=None,
        receipt_text=receipt_text,
    )

    extracted = ai_res.get("data") or {}
    return {
        "receipt_name": orig_name,
        "receipt_path": stored.location,
        "configuration_required": ai_res.get("configuration_required", False),
        "message": ai_res.get("error") or "Receipt processed. Review and save expense details.",
        "suggestion": {
            "title": title or orig_name.rsplit(".", 1)[0],
            "vendor_name": extracted.get("extracted_vendor"),
            "category": extracted.get("category") if extracted.get("category") in EXPENSE_CATEGORIES else "Other expenses",
            "amount": extracted.get("extracted_amount"),
            "tax_amount": extracted.get("extracted_tax") or 0,
            "expense_date": extracted.get("extracted_date") or date.today().isoformat(),
            "confidence": extracted.get("confidence"),
        },
    }


@router.patch("/{expense_id}", response_model=ExpenseOut)
def update_expense(
    expense_id: str,
    payload: ExpenseUpdateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    exp = (
        db.query(Expense)
        .filter(Expense.id == expense_id, Expense.business_id == ctx.business.id)
        .first()
    )
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found.")

    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] in ("Approved", "Rejected", "Reimbursed"):
        if ctx.member.role not in ("Owner", "Admin", "Finance Manager"):
            raise HTTPException(
                status_code=403,
                detail="Only Owner, Admin, or Finance Manager can approve or reject expenses.",
            )
        exp.approved_by = ctx.user.id

    for k, v in data.items():
        if k in ("amount", "tax_amount", "total_amount") and v is not None:
            setattr(exp, k, Decimal(str(round(v, 2))))
        else:
            setattr(exp, k, v)

    if "amount" in data or "tax_amount" in data:
        if "total_amount" not in data:
            exp.total_amount = exp.amount + exp.tax_amount

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="expense",
        entity_id=exp.id,
        action="expense_updated",
        details={"updated_fields": list(data.keys())},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(exp)
    return _to_out(exp)


@router.delete("/{expense_id}")
def delete_expense(
    expense_id: str,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager")),
    db: Session = Depends(get_db),
):
    exp = (
        db.query(Expense)
        .filter(Expense.id == expense_id, Expense.business_id == ctx.business.id)
        .first()
    )
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found.")
    db.delete(exp)
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="expense",
        entity_id=expense_id,
        action="expense_deleted",
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Expense deleted."}

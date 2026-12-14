from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context, get_client_ip, require_roles
from app.core.security import validate_gstin
from app.database.session import get_db
from app.models.entities import Expense, Invoice, Supplier
from app.schemas.schemas import SupplierCreateRequest, SupplierOut, SupplierUpdateRequest
from app.services.audit_service import record_audit

router = APIRouter(prefix="/suppliers", tags=["Suppliers"])


def _supplier_out(db: Session, sup: Supplier) -> SupplierOut:
    invs = (
        db.query(Invoice)
        .filter(
            Invoice.business_id == sup.business_id,
            Invoice.invoice_type == "payable",
            Invoice.status != "Rejected",
            (Invoice.supplier_id == sup.id) | (Invoice.vendor_name == (sup.company_name or sup.supplier_name)),
        )
        .all()
    )
    total_purchases = sum(float(i.grand_total or 0) for i in invs)
    outstanding = sum(float(i.grand_total or 0) for i in invs if i.status != "Paid")
    return SupplierOut(
        id=sup.id,
        business_id=sup.business_id,
        supplier_name=sup.supplier_name,
        company_name=sup.company_name,
        email=sup.email,
        phone=sup.phone,
        gstin=sup.gstin,
        address=sup.address,
        notes=sup.notes,
        total_recorded_purchases=round(total_purchases, 2),
        outstanding_payable=round(outstanding, 2),
        invoice_count=len(invs),
        created_at=sup.created_at,
    )


@router.get("", response_model=List[SupplierOut])
def list_suppliers(
    search: Optional[str] = Query(default=None),
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    q = db.query(Supplier).filter(Supplier.business_id == ctx.business.id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            (Supplier.supplier_name.ilike(term))
            | (Supplier.company_name.ilike(term))
            | (Supplier.gstin.ilike(term))
            | (Supplier.email.ilike(term))
        )
    rows = q.order_by(Supplier.created_at.desc()).all()
    return [_supplier_out(db, r) for r in rows]


@router.post("", response_model=SupplierOut, status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    gstin_clean = payload.gstin.strip().upper() if payload.gstin and payload.gstin.strip() else None
    if gstin_clean:
        ok, _, err = validate_gstin(gstin_clean)
        if not ok:
            raise HTTPException(status_code=422, detail=f"Invalid supplier GSTIN: {err}")

    sup = Supplier(
        business_id=ctx.business.id,
        supplier_name=payload.supplier_name.strip(),
        company_name=payload.company_name.strip() if payload.company_name else None,
        email=payload.email,
        phone=payload.phone,
        gstin=gstin_clean,
        address=payload.address,
        notes=payload.notes,
    )
    db.add(sup)
    db.flush()
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="supplier",
        entity_id=sup.id,
        action="supplier_created",
        details={"supplier_name": sup.supplier_name, "company_name": sup.company_name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(sup)
    return _supplier_out(db, sup)


@router.get("/{supplier_id}")
def get_supplier_detail(
    supplier_id: str,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    sup = (
        db.query(Supplier)
        .filter(Supplier.id == supplier_id, Supplier.business_id == ctx.business.id)
        .first()
    )
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found.")

    invs = (
        db.query(Invoice)
        .filter(
            Invoice.business_id == ctx.business.id,
            (Invoice.supplier_id == sup.id) | (Invoice.vendor_name == (sup.company_name or sup.supplier_name)),
        )
        .order_by(Invoice.created_at.desc())
        .all()
    )
    exps = (
        db.query(Expense)
        .filter(
            Expense.business_id == ctx.business.id,
            (Expense.supplier_id == sup.id) | (Expense.vendor_name == (sup.company_name or sup.supplier_name)),
        )
        .order_by(Expense.expense_date.desc())
        .all()
    )

    return {
        "supplier": _supplier_out(db, sup),
        "invoices": [
            {
                "id": i.id,
                "invoice_number": i.invoice_number,
                "date": i.invoice_date.isoformat() if i.invoice_date else None,
                "grand_total": float(i.grand_total or 0),
                "status": i.status,
            }
            for i in invs
        ],
        "expenses": [
            {
                "id": e.id,
                "title": e.title,
                "category": e.category,
                "date": e.expense_date.isoformat(),
                "total_amount": float(e.total_amount),
                "status": e.status,
            }
            for e in exps
        ],
    }


@router.patch("/{supplier_id}", response_model=SupplierOut)
def update_supplier(
    supplier_id: str,
    payload: SupplierUpdateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    sup = (
        db.query(Supplier)
        .filter(Supplier.id == supplier_id, Supplier.business_id == ctx.business.id)
        .first()
    )
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found.")

    data = payload.model_dump(exclude_unset=True)
    if "gstin" in data and data["gstin"]:
        cleaned = data["gstin"].strip().upper()
        ok, _, err = validate_gstin(cleaned)
        if not ok:
            raise HTTPException(status_code=422, detail=f"Invalid supplier GSTIN: {err}")
        data["gstin"] = cleaned

    for k, v in data.items():
        setattr(sup, k, v)

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="supplier",
        entity_id=sup.id,
        action="supplier_updated",
        details={"fields": list(data.keys())},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(sup)
    return _supplier_out(db, sup)


@router.delete("/{supplier_id}")
def delete_supplier(
    supplier_id: str,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager")),
    db: Session = Depends(get_db),
):
    sup = (
        db.query(Supplier)
        .filter(Supplier.id == supplier_id, Supplier.business_id == ctx.business.id)
        .first()
    )
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found.")
    name = sup.company_name or sup.supplier_name
    db.delete(sup)
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="supplier",
        entity_id=supplier_id,
        action="supplier_deleted",
        details={"name": name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Supplier deleted."}

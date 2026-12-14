import tempfile
import uuid
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context, get_client_ip, require_roles
from app.core.config import get_settings
from app.core.security import rate_limiter
from app.database.session import get_db
from app.models.entities import AuditLog, Invoice, InvoiceItem
from app.schemas.schemas import InvoiceCreateUpdateRequest, InvoiceItemOut, InvoiceOut
from app.services.ai_service import extract_invoice_with_openai, extract_text_from_file
from app.services.audit_service import create_notification, record_audit
from app.services.finance_service import detect_duplicate_invoice, validate_invoice_arithmetic
from app.services.storage_service import read_document_bytes, save_document

router = APIRouter(prefix="/invoices", tags=["Invoices"])

ALLOWED_MIME_TYPES = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
}
ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png"}


def _to_out(inv: Invoice) -> InvoiceOut:
    return InvoiceOut(
        id=inv.id,
        business_id=inv.business_id,
        supplier_id=inv.supplier_id,
        invoice_type=inv.invoice_type,
        vendor_name=inv.vendor_name,
        vendor_gstin=inv.vendor_gstin,
        buyer_name=inv.buyer_name,
        buyer_gstin=inv.buyer_gstin,
        invoice_number=inv.invoice_number,
        invoice_date=inv.invoice_date,
        due_date=inv.due_date,
        subtotal=float(inv.subtotal) if inv.subtotal is not None else None,
        cgst=float(inv.cgst) if inv.cgst is not None else None,
        sgst=float(inv.sgst) if inv.sgst is not None else None,
        igst=float(inv.igst) if inv.igst is not None else None,
        total_tax=float(inv.total_tax) if inv.total_tax is not None else None,
        grand_total=float(inv.grand_total) if inv.grand_total is not None else None,
        currency=inv.currency,
        payment_terms=inv.payment_terms,
        status=inv.status,
        confidence_score=float(inv.confidence_score) if inv.confidence_score is not None else None,
        arithmetic_valid=inv.arithmetic_valid,
        arithmetic_notes=inv.arithmetic_notes,
        duplicate_warning=inv.duplicate_warning,
        duplicate_of_id=inv.duplicate_of_id,
        file_name=inv.file_name,
        file_mime=inv.file_mime,
        items=[
            InvoiceItemOut(
                id=it.id,
                description=it.description,
                hsn_sac=it.hsn_sac,
                quantity=float(it.quantity),
                unit_price=float(it.unit_price),
                taxable_amount=float(it.taxable_amount),
                gst_rate=float(it.gst_rate) if it.gst_rate is not None else None,
                total_amount=float(it.total_amount),
            )
            for it in (inv.items or [])
        ],
        created_at=inv.created_at,
        updated_at=inv.updated_at,
    )


def _dec(val: Optional[float]) -> Optional[Decimal]:
    if val is None:
        return None
    return Decimal(str(round(val, 2)))


def _parse_iso_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return date.fromisoformat(str(val)[:10])
    except ValueError:
        return None


@router.get("", response_model=List[InvoiceOut])
def list_invoices(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    invoice_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    q = db.query(Invoice).filter(Invoice.business_id == ctx.business.id)
    if status_filter and status_filter != "All":
        q = q.filter(Invoice.status == status_filter)
    if invoice_type and invoice_type != "all":
        q = q.filter(Invoice.invoice_type == invoice_type)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            (Invoice.invoice_number.ilike(term))
            | (Invoice.vendor_name.ilike(term))
            | (Invoice.buyer_name.ilike(term))
            | (Invoice.vendor_gstin.ilike(term))
        )
    rows = q.order_by(Invoice.created_at.desc()).all()
    return [_to_out(r) for r in rows]


@router.post("/upload")
async def upload_invoice(
    request: Request,
    file: UploadFile = File(...),
    invoice_type: str = Form(default="payable"),
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    rate_limiter.check(request, bucket="invoice_upload", limit=30)
    settings = get_settings()

    if invoice_type not in ("payable", "receivable"):
        raise HTTPException(status_code=422, detail="invoice_type must be 'payable' or 'receivable'.")

    orig_name = Path(file.filename or "invoice").name
    ext = Path(orig_name).suffix.lower()
    mime = (file.content_type or "").lower()

    if ext not in ALLOWED_EXTENSIONS and mime not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported file type. Please upload a PDF, JPG, or PNG invoice.",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    safe_ext = ext if ext in ALLOWED_EXTENSIONS else ALLOWED_MIME_TYPES.get(mime, ".bin")
    stored_name = f"{uuid.uuid4()}{safe_ext}"
    stored = save_document(
        business_id=ctx.business.id,
        folder="invoices",
        stored_filename=stored_name,
        content=content,
        mime_type=mime or "application/octet-stream",
    )

    temp_file_path: Optional[Path] = None
    try:
        if stored.backend == "local":
            processing_path = Path(stored.location)
        else:
            with tempfile.NamedTemporaryFile(delete=False, suffix=safe_ext) as tmp:
                tmp.write(content)
                temp_file_path = Path(tmp.name)
            processing_path = temp_file_path

        ocr_text, ocr_note = extract_text_from_file(processing_path, mime)
        ai_result = extract_invoice_with_openai(file_path=processing_path, mime_type=mime, extracted_text=ocr_text)
    finally:
        if temp_file_path and temp_file_path.exists():
            temp_file_path.unlink(missing_ok=True)

    inv = Invoice(
        business_id=ctx.business.id,
        invoice_type=invoice_type,
        status="Review Required" if ai_result.get("data") else "Uploaded",
        file_path=stored.location,
        file_name=orig_name,
        file_mime=mime or "application/octet-stream",
        ocr_text=ocr_text or ocr_note,
        created_by=ctx.user.id,
    )

    extracted = ai_result.get("data")
    if extracted:
        inv.extracted_raw_json = extracted
        inv.vendor_name = extracted.get("vendor_name")
        inv.vendor_gstin = extracted.get("vendor_gstin")
        inv.buyer_name = extracted.get("buyer_name")
        inv.buyer_gstin = extracted.get("buyer_gstin")
        inv.invoice_number = extracted.get("invoice_number")
        inv.invoice_date = _parse_iso_date(extracted.get("invoice_date"))
        inv.due_date = _parse_iso_date(extracted.get("due_date"))
        inv.subtotal = _dec(extracted.get("subtotal"))
        inv.cgst = _dec(extracted.get("cgst"))
        inv.sgst = _dec(extracted.get("sgst"))
        inv.igst = _dec(extracted.get("igst"))
        inv.total_tax = _dec(extracted.get("total_tax"))
        inv.grand_total = _dec(extracted.get("grand_total"))
        inv.currency = extracted.get("currency") or "INR"
        inv.payment_terms = extracted.get("payment_terms")
        conf = extracted.get("confidence")
        inv.confidence_score = Decimal(str(round(float(conf), 3))) if conf is not None else None

        arith_ok, arith_notes = validate_invoice_arithmetic(
            extracted.get("subtotal"),
            extracted.get("cgst"),
            extracted.get("sgst"),
            extracted.get("igst"),
            extracted.get("total_tax"),
            extracted.get("grand_total"),
        )
        inv.arithmetic_valid = arith_ok
        inv.arithmetic_notes = arith_notes

        dup = detect_duplicate_invoice(
            db, ctx.business.id, inv.invoice_number, inv.vendor_name, extracted.get("grand_total")
        )
        if dup:
            inv.duplicate_warning = True
            inv.duplicate_of_id = dup.id

    db.add(inv)
    db.flush()

    if extracted and isinstance(extracted.get("items"), list):
        for item in extracted["items"][:50]:
            if not item.get("description"):
                continue
            db.add(
                InvoiceItem(
                    business_id=ctx.business.id,
                    invoice_id=inv.id,
                    description=str(item.get("description"))[:500],
                    hsn_sac=item.get("hsn_sac"),
                    quantity=Decimal(str(item.get("quantity") or 1)),
                    unit_price=Decimal(str(item.get("unit_price") or 0)),
                    taxable_amount=Decimal(str(item.get("taxable_amount") or 0)),
                    gst_rate=Decimal(str(item.get("gst_rate"))) if item.get("gst_rate") is not None else None,
                    total_amount=Decimal(str(item.get("total_amount") or 0)),
                )
            )

    if inv.duplicate_warning:
        create_notification(
            db,
            business_id=ctx.business.id,
            title="Possible Duplicate Invoice Uploaded",
            message=f"Invoice {inv.invoice_number or orig_name} may duplicate an existing record.",
            severity="warning",
            link="/app/invoices",
        )

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="invoice",
        entity_id=inv.id,
        action="invoice_uploaded",
        details={
            "file_name": orig_name,
            "ai_extracted": bool(extracted),
            "configuration_required": ai_result.get("configuration_required", False),
        },
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(inv)

    return {
        "invoice": _to_out(inv),
        "ai_extracted": bool(extracted),
        "configuration_required": ai_result.get("configuration_required", False),
        "ai_message": ai_result.get("error") or "AI extraction completed. Please review fields before approving.",
    }


@router.post("", response_model=InvoiceOut, status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: InvoiceCreateUpdateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    arith_ok, arith_notes = validate_invoice_arithmetic(
        payload.subtotal, payload.cgst, payload.sgst, payload.igst, payload.total_tax, payload.grand_total
    )
    dup = detect_duplicate_invoice(
        db, ctx.business.id, payload.invoice_number, payload.vendor_name, payload.grand_total
    )

    inv = Invoice(
        business_id=ctx.business.id,
        supplier_id=payload.supplier_id,
        invoice_type=payload.invoice_type,
        vendor_name=payload.vendor_name,
        vendor_gstin=payload.vendor_gstin.strip().upper() if payload.vendor_gstin else None,
        buyer_name=payload.buyer_name,
        buyer_gstin=payload.buyer_gstin.strip().upper() if payload.buyer_gstin else None,
        invoice_number=payload.invoice_number,
        invoice_date=payload.invoice_date,
        due_date=payload.due_date,
        subtotal=_dec(payload.subtotal),
        cgst=_dec(payload.cgst),
        sgst=_dec(payload.sgst),
        igst=_dec(payload.igst),
        total_tax=_dec(payload.total_tax),
        grand_total=_dec(payload.grand_total),
        currency=payload.currency,
        payment_terms=payload.payment_terms,
        status=payload.status or "Review Required",
        arithmetic_valid=arith_ok,
        arithmetic_notes=arith_notes,
        duplicate_warning=bool(dup),
        duplicate_of_id=dup.id if dup else None,
        created_by=ctx.user.id,
    )
    db.add(inv)
    db.flush()

    if payload.items:
        for it in payload.items:
            db.add(
                InvoiceItem(
                    business_id=ctx.business.id,
                    invoice_id=inv.id,
                    description=it.description,
                    hsn_sac=it.hsn_sac,
                    quantity=Decimal(str(it.quantity)),
                    unit_price=Decimal(str(it.unit_price)),
                    taxable_amount=Decimal(str(it.taxable_amount)),
                    gst_rate=Decimal(str(it.gst_rate)) if it.gst_rate is not None else None,
                    total_amount=Decimal(str(it.total_amount)),
                )
            )

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="invoice",
        entity_id=inv.id,
        action="invoice_created_manual",
        details={"invoice_number": inv.invoice_number, "grand_total": payload.grand_total},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(inv)
    return _to_out(inv)


@router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    invoice_id: str,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return _to_out(inv)


@router.get("/{invoice_id}/file")
def download_invoice_file(
    invoice_id: str,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not inv or not inv.file_path:
        raise HTTPException(status_code=404, detail="Original uploaded document not found.")
    raw_bytes = read_document_bytes(inv.file_path)
    if raw_bytes is None:
        raise HTTPException(status_code=404, detail="Document file is missing from storage.")
    safe_filename = Path(inv.file_name or "invoice").name.replace('"', "")
    return Response(
        content=raw_bytes,
        media_type=inv.file_mime or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{safe_filename}"'},
    )


@router.get("/{invoice_id}/history")
def get_invoice_history(
    invoice_id: str,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    logs = (
        db.query(AuditLog)
        .filter(
            AuditLog.business_id == ctx.business.id,
            AuditLog.entity_type == "invoice",
            AuditLog.entity_id == invoice_id,
        )
        .order_by(AuditLog.created_at.desc())
        .all()
    )
    return [
        {
            "id": l.id,
            "action": l.action,
            "details": l.details_json,
            "created_at": l.created_at,
        }
        for l in logs
    ]


@router.patch("/{invoice_id}", response_model=InvoiceOut)
def update_invoice(
    invoice_id: str,
    payload: InvoiceCreateUpdateRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    data = payload.model_dump(exclude_unset=True)
    items_data = data.pop("items", None)

    changes = {}
    decimal_fields = {"subtotal", "cgst", "sgst", "igst", "total_tax", "grand_total"}
    for k, v in data.items():
        if k in ("vendor_gstin", "buyer_gstin") and v:
            v = v.strip().upper()
        new_val = _dec(v) if k in decimal_fields else v
        old_val = getattr(inv, k)
        if old_val != new_val:
            changes[k] = {"from": str(old_val) if old_val is not None else None, "to": str(new_val) if new_val is not None else None}
        setattr(inv, k, new_val)

    if items_data is not None:
        db.query(InvoiceItem).filter(InvoiceItem.invoice_id == inv.id).delete()
        for it in items_data:
            db.add(
                InvoiceItem(
                    business_id=ctx.business.id,
                    invoice_id=inv.id,
                    description=it["description"],
                    hsn_sac=it.get("hsn_sac"),
                    quantity=Decimal(str(it.get("quantity", 1))),
                    unit_price=Decimal(str(it.get("unit_price", 0))),
                    taxable_amount=Decimal(str(it.get("taxable_amount", 0))),
                    gst_rate=Decimal(str(it["gst_rate"])) if it.get("gst_rate") is not None else None,
                    total_amount=Decimal(str(it.get("total_amount", 0))),
                )
            )
        changes["items_updated"] = len(items_data)

    arith_ok, arith_notes = validate_invoice_arithmetic(
        float(inv.subtotal) if inv.subtotal is not None else None,
        float(inv.cgst) if inv.cgst is not None else None,
        float(inv.sgst) if inv.sgst is not None else None,
        float(inv.igst) if inv.igst is not None else None,
        float(inv.total_tax) if inv.total_tax is not None else None,
        float(inv.grand_total) if inv.grand_total is not None else None,
    )
    inv.arithmetic_valid = arith_ok
    inv.arithmetic_notes = arith_notes

    dup = detect_duplicate_invoice(
        db,
        ctx.business.id,
        inv.invoice_number,
        inv.vendor_name,
        float(inv.grand_total) if inv.grand_total is not None else None,
        exclude_id=inv.id,
    )
    inv.duplicate_warning = bool(dup)
    inv.duplicate_of_id = dup.id if dup else None

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="invoice",
        entity_id=inv.id,
        action="invoice_updated",
        details={"changes": changes},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(inv)
    return _to_out(inv)


@router.delete("/{invoice_id}")
def delete_invoice(
    invoice_id: str,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager")),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    inv_num = inv.invoice_number
    db.delete(inv)
    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="invoice",
        entity_id=invoice_id,
        action="invoice_deleted",
        details={"invoice_number": inv_num},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Invoice deleted."}

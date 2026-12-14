import uuid
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context, get_client_ip, require_roles
from app.database.session import get_db
from app.models.entities import BankTransaction, Invoice, ReconciliationMatch
from app.schemas.schemas import ManualMatchRequest, MatchReviewRequest
from app.services.audit_service import record_audit
from app.services.finance_service import ingest_bank_statement_csv, match_bank_transactions_to_invoices

router = APIRouter(prefix="/reconciliation", tags=["Payment Reconciliation"])


@router.get("")
def get_reconciliation_workspace(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    txs = (
        db.query(BankTransaction)
        .filter(BankTransaction.business_id == ctx.business.id)
        .order_by(BankTransaction.transaction_date.desc())
        .all()
    )
    matches = (
        db.query(ReconciliationMatch)
        .filter(ReconciliationMatch.business_id == ctx.business.id)
        .order_by(ReconciliationMatch.created_at.desc())
        .all()
    )
    invoices = {
        inv.id: inv
        for inv in db.query(Invoice).filter(Invoice.business_id == ctx.business.id).all()
    }
    tx_map = {t.id: t for t in txs}

    match_items = []
    for m in matches:
        tx = tx_map.get(m.bank_transaction_id)
        inv = invoices.get(m.invoice_id) if m.invoice_id else None
        match_items.append({
            "id": m.id,
            "match_type": m.match_type,
            "confidence_score": float(m.confidence_score),
            "match_reason": m.match_reason,
            "amount_difference": float(m.amount_difference),
            "status": m.status,
            "reviewed_at": m.reviewed_at,
            "bank_transaction": {
                "id": tx.id,
                "date": tx.transaction_date.isoformat(),
                "description": tx.description,
                "debit": float(tx.debit),
                "credit": float(tx.credit),
                "reference": tx.reference,
            } if tx else None,
            "invoice": {
                "id": inv.id,
                "invoice_number": inv.invoice_number,
                "party": inv.buyer_name if inv.invoice_type == "receivable" else inv.vendor_name,
                "invoice_type": inv.invoice_type,
                "grand_total": float(inv.grand_total or 0),
                "status": inv.status,
            } if inv else None,
        })

    counts = {
        "total": len(txs),
        "matched": sum(1 for t in txs if t.reconciliation_status == "Matched"),
        "unmatched": sum(1 for t in txs if t.reconciliation_status == "Unmatched"),
        "possible_matches": sum(1 for t in txs if t.reconciliation_status == "Possible Match"),
        "amount_mismatches": sum(1 for t in txs if t.reconciliation_status == "Amount Mismatch"),
        "duplicates": sum(1 for t in txs if t.reconciliation_status == "Duplicate" or t.is_duplicate),
    }

    return {
        "counts": counts,
        "transactions": [
            {
                "id": t.id,
                "transaction_date": t.transaction_date.isoformat(),
                "description": t.description,
                "debit": float(t.debit),
                "credit": float(t.credit),
                "reference": t.reference,
                "is_duplicate": t.is_duplicate,
                "reconciliation_status": t.reconciliation_status,
            }
            for t in txs
        ],
        "matches": match_items,
        "unpaid_invoices": [
            {
                "id": inv.id,
                "invoice_number": inv.invoice_number or "Draft",
                "invoice_type": inv.invoice_type,
                "party": (inv.buyer_name if inv.invoice_type == "receivable" else inv.vendor_name) or "Unknown",
                "grand_total": float(inv.grand_total or 0),
                "status": inv.status,
            }
            for inv in invoices.values()
            if inv.status not in ("Paid", "Rejected")
        ],
    }


@router.post("/upload-csv")
async def upload_bank_statement_csv(
    request: Request,
    file: UploadFile = File(...),
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=415, detail="Please upload a CSV bank statement file.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    batch_id = str(uuid.uuid4())
    try:
        result = ingest_bank_statement_csv(db, ctx.business.id, content, batch_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="bank_statement",
        entity_id=batch_id,
        action="bank_csv_imported",
        details={"filename": file.filename, **result},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return result


@router.post("/run-matching")
def rerun_matching(
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    created = match_bank_transactions_to_invoices(db, ctx.business.id)
    db.commit()
    return {"suggestions_created": created}


@router.post("/matches/{match_id}/review")
def review_match(
    match_id: str,
    payload: MatchReviewRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    match = (
        db.query(ReconciliationMatch)
        .filter(ReconciliationMatch.id == match_id, ReconciliationMatch.business_id == ctx.business.id)
        .first()
    )
    if not match:
        raise HTTPException(status_code=404, detail="Reconciliation match not found.")

    tx = db.query(BankTransaction).filter(BankTransaction.id == match.bank_transaction_id).first()
    inv = db.query(Invoice).filter(Invoice.id == match.invoice_id).first() if match.invoice_id else None

    match.status = payload.decision
    match.reviewed_by = ctx.user.id
    match.reviewed_at = datetime.now(timezone.utc)

    if payload.decision == "Approved":
        if tx:
            tx.reconciliation_status = "Matched"
        if inv and float(match.amount_difference) < 1.0:
            inv.status = "Paid"
    elif payload.decision == "Rejected":
        if tx:
            tx.reconciliation_status = "Unmatched"

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="reconciliation_match",
        entity_id=match.id,
        action=f"match_{payload.decision.lower()}",
        details={"invoice_id": match.invoice_id, "bank_transaction_id": match.bank_transaction_id},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": match.status}


@router.post("/manual-match")
def create_manual_match(
    payload: ManualMatchRequest,
    request: Request,
    ctx: BusinessContext = Depends(require_roles("Owner", "Admin", "Finance Manager", "Accountant")),
    db: Session = Depends(get_db),
):
    tx = (
        db.query(BankTransaction)
        .filter(BankTransaction.id == payload.bank_transaction_id, BankTransaction.business_id == ctx.business.id)
        .first()
    )
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == payload.invoice_id, Invoice.business_id == ctx.business.id)
        .first()
    )
    if not tx or not inv:
        raise HTTPException(status_code=404, detail="Bank transaction or invoice not found in this business.")

    tx_amt = float(tx.credit if float(tx.credit) > 0 else tx.debit)
    inv_amt = float(inv.grand_total or 0)
    diff = abs(tx_amt - inv_amt)

    match = ReconciliationMatch(
        business_id=ctx.business.id,
        bank_transaction_id=tx.id,
        invoice_id=inv.id,
        match_type="Manual",
        confidence_score=Decimal("1.000"),
        match_reason=payload.notes or "Manually matched by finance user.",
        amount_difference=Decimal(str(round(diff, 2))),
        status="Approved",
        reviewed_by=ctx.user.id,
        reviewed_at=datetime.now(timezone.utc),
    )
    db.add(match)
    tx.reconciliation_status = "Matched"
    if diff < 1.0:
        inv.status = "Paid"

    record_audit(
        db,
        business_id=ctx.business.id,
        user_id=ctx.user.id,
        entity_type="reconciliation_match",
        entity_id=tx.id,
        action="manual_match_created",
        details={"invoice_id": inv.id, "amount_difference": diff},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Transaction matched to invoice."}

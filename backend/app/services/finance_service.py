import csv
import io
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.security import validate_gstin
from app.models.entities import (
    BankTransaction,
    Business,
    Expense,
    Invoice,
    ReconciliationMatch,
    Supplier,
)


def _f(val: Any) -> float:
    if val is None:
        return 0.0
    return float(val)


def validate_invoice_arithmetic(
    subtotal: Optional[float],
    cgst: Optional[float],
    sgst: Optional[float],
    igst: Optional[float],
    total_tax: Optional[float],
    grand_total: Optional[float],
) -> Tuple[Optional[bool], str]:
    """Validate arithmetic consistency of invoice amounts within ₹1.00 rounding tolerance."""
    if subtotal is None or grand_total is None:
        return None, "Arithmetic check incomplete: subtotal or grand total is missing."

    c = cgst or 0.0
    s = sgst or 0.0
    i = igst or 0.0
    tax_sum = round(c + s + i, 2)
    notes = []

    if total_tax is not None and abs(total_tax - tax_sum) > 1.0:
        notes.append(f"Total tax (₹{total_tax:,.2f}) differs from CGST+SGST+IGST (₹{tax_sum:,.2f}).")

    effective_tax = total_tax if total_tax is not None else tax_sum
    expected_grand = round(subtotal + effective_tax, 2)
    if abs(grand_total - expected_grand) > 1.0:
        notes.append(f"Grand total (₹{grand_total:,.2f}) differs from subtotal + tax (₹{expected_grand:,.2f}).")

    if c > 0 and s > 0 and i > 0:
        notes.append("Both CGST/SGST and IGST are non-zero on the same invoice; verify GST classification.")

    if notes:
        return False, " ".join(notes)
    return True, "Subtotal + taxes match grand total within ₹1.00 rounding tolerance."


def detect_duplicate_invoice(
    db: Session,
    business_id: str,
    invoice_number: Optional[str],
    vendor_name: Optional[str],
    grand_total: Optional[float],
    exclude_id: Optional[str] = None,
) -> Optional[Invoice]:
    """Detect potential duplicate invoices within the same business workspace."""
    if not invoice_number or not invoice_number.strip():
        return None
    q = db.query(Invoice).filter(
        Invoice.business_id == business_id,
        Invoice.invoice_number == invoice_number.strip(),
        Invoice.status != "Rejected",
    )
    if exclude_id:
        q = q.filter(Invoice.id != exclude_id)
    candidates = q.all()
    for cand in candidates:
        same_vendor = (
            not vendor_name
            or not cand.vendor_name
            or cand.vendor_name.strip().lower() == vendor_name.strip().lower()
        )
        same_amount = (
            grand_total is None
            or cand.grand_total is None
            or abs(float(cand.grand_total) - float(grand_total)) < 1.0
        )
        if same_vendor or same_amount:
            return cand
    return None


def compute_dashboard_metrics(db: Session, business_id: str) -> Dict[str, Any]:
    """Calculate all main dashboard metrics and charts strictly from database records."""
    today = date.today()
    invoices = db.query(Invoice).filter(Invoice.business_id == business_id).order_by(Invoice.created_at.desc()).all()
    expenses = db.query(Expense).filter(Expense.business_id == business_id).order_by(Expense.expense_date.desc()).all()
    bank_txs = db.query(BankTransaction).filter(BankTransaction.business_id == business_id).all()

    total_invoices = len(invoices)
    active_expenses = [e for e in expenses if e.status != "Rejected"]
    total_expenses_amount = sum(_f(e.total_amount) for e in active_expenses)

    receivables = [inv for inv in invoices if inv.invoice_type == "receivable" and inv.status != "Rejected"]
    payables = [inv for inv in invoices if inv.invoice_type == "payable" and inv.status != "Rejected"]

    total_revenue_recorded = sum(_f(inv.grand_total) for inv in receivables)
    outstanding_receivables = sum(_f(inv.grand_total) for inv in receivables if inv.status != "Paid")
    pending_payables = sum(_f(inv.grand_total) for inv in payables if inv.status != "Paid")

    paid_inflows = sum(_f(inv.grand_total) for inv in receivables if inv.status == "Paid")
    paid_outflows = sum(_f(inv.grand_total) for inv in payables if inv.status == "Paid")
    bank_net = sum(_f(tx.credit) - _f(tx.debit) for tx in bank_txs) if bank_txs else 0.0
    estimated_cash_position = bank_net if bank_txs else (paid_inflows - paid_outflows - total_expenses_amount)

    # Monthly series (Revenue vs Expenses + Cash Flow Trend)
    monthly_map: Dict[str, Dict[str, Any]] = {}
    for inv in receivables:
        d = inv.invoice_date or inv.created_at.date()
        key = d.strftime("%Y-%m")
        label = d.strftime("%b %Y")
        bucket = monthly_map.setdefault(key, {"month": label, "revenue": 0.0, "expenses": 0.0, "net_cash_flow": 0.0})
        bucket["revenue"] += _f(inv.grand_total)
        if inv.status == "Paid":
            bucket["net_cash_flow"] += _f(inv.grand_total)

    for inv in payables:
        if inv.status == "Paid":
            d = inv.invoice_date or inv.created_at.date()
            key = d.strftime("%Y-%m")
            label = d.strftime("%b %Y")
            bucket = monthly_map.setdefault(key, {"month": label, "revenue": 0.0, "expenses": 0.0, "net_cash_flow": 0.0})
            bucket["net_cash_flow"] -= _f(inv.grand_total)

    for exp in active_expenses:
        d = exp.expense_date
        key = d.strftime("%Y-%m")
        label = d.strftime("%b %Y")
        bucket = monthly_map.setdefault(key, {"month": label, "revenue": 0.0, "expenses": 0.0, "net_cash_flow": 0.0})
        bucket["expenses"] += _f(exp.total_amount)
        bucket["net_cash_flow"] -= _f(exp.total_amount)

    monthly_series = [
        {
            "month": monthly_map[k]["month"],
            "revenue": round(monthly_map[k]["revenue"], 2),
            "expenses": round(monthly_map[k]["expenses"], 2),
            "net_cash_flow": round(monthly_map[k]["net_cash_flow"], 2),
        }
        for k in sorted(monthly_map.keys())
    ]

    # Expense category distribution
    cat_map: Dict[str, float] = defaultdict(float)
    for exp in active_expenses:
        cat_map[exp.category] += _f(exp.total_amount)
    expense_by_category = sorted(
        [{"name": k, "value": round(v, 2)} for k, v in cat_map.items()],
        key=lambda x: x["value"],
        reverse=True,
    )

    # Invoice status distribution
    status_map: Dict[str, int] = defaultdict(int)
    for inv in invoices:
        status_map[inv.status] += 1
    invoice_status_distribution = [{"status": k, "count": v} for k, v in status_map.items()]

    # Invoice processing statistics
    review_required_count = status_map.get("Review Required", 0) + status_map.get("Uploaded", 0)
    approved_or_paid = status_map.get("Approved", 0) + status_map.get("Paid", 0)
    overdue_count = sum(
        1
        for inv in invoices
        if inv.status == "Overdue" or (inv.due_date and inv.due_date < today and inv.status not in ("Paid", "Rejected"))
    )

    # Recent transactions (combined latest invoices + expenses + bank txs)
    recent_transactions: List[Dict[str, Any]] = []
    for inv in invoices[:5]:
        recent_transactions.append({
            "id": inv.id,
            "kind": "Receivable" if inv.invoice_type == "receivable" else "Payable Invoice",
            "party": (inv.buyer_name if inv.invoice_type == "receivable" else inv.vendor_name) or "Unknown Party",
            "reference": inv.invoice_number or "No Number",
            "date": (inv.invoice_date or inv.created_at.date()).isoformat(),
            "amount": round(_f(inv.grand_total), 2),
            "status": inv.status,
        })
    for exp in active_expenses[:5]:
        recent_transactions.append({
            "id": exp.id,
            "kind": f"Expense ({exp.category})",
            "party": exp.vendor_name or exp.title,
            "reference": exp.title,
            "date": exp.expense_date.isoformat(),
            "amount": round(_f(exp.total_amount), 2),
            "status": exp.status,
        })
    recent_transactions.sort(key=lambda x: x["date"], reverse=True)
    recent_transactions = recent_transactions[:8]

    # Upcoming payment deadlines
    upcoming_deadlines = []
    for inv in invoices:
        if inv.due_date and inv.status not in ("Paid", "Rejected"):
            days_left = (inv.due_date - today).days
            if -30 <= days_left <= 30:
                upcoming_deadlines.append({
                    "id": inv.id,
                    "invoice_number": inv.invoice_number or "Draft",
                    "party": (inv.buyer_name if inv.invoice_type == "receivable" else inv.vendor_name) or "Unknown",
                    "invoice_type": inv.invoice_type,
                    "due_date": inv.due_date.isoformat(),
                    "days_remaining": days_left,
                    "amount": round(_f(inv.grand_total), 2),
                    "status": "Overdue" if days_left < 0 else inv.status,
                })
    upcoming_deadlines.sort(key=lambda x: x["days_remaining"])

    # Database-derived alerts (never fabricated)
    alerts: List[Dict[str, str]] = []
    if overdue_count > 0:
        alerts.append({
            "severity": "warning",
            "title": f"{overdue_count} Overdue Invoice{'s' if overdue_count > 1 else ''}",
            "detail": "Follow up on overdue receivables or clear overdue supplier payables to avoid late penalties.",
            "link": "/app/invoices",
        })
    missing_gstin = sum(1 for inv in invoices if not inv.vendor_gstin and inv.status != "Rejected")
    if missing_gstin > 0:
        alerts.append({
            "severity": "warning",
            "title": f"{missing_gstin} Invoice{'s' if missing_gstin > 1 else ''} Missing Vendor GSTIN",
            "detail": "Input tax credit (ITC) review recommended before GST return preparation.",
            "link": "/app/gst",
        })
    arith_issues = sum(1 for inv in invoices if inv.arithmetic_valid is False)
    if arith_issues > 0:
        alerts.append({
            "severity": "error",
            "title": f"{arith_issues} Invoice Arithmetic Discrepancy",
            "detail": "Taxable subtotal plus GST does not match the recorded grand total.",
            "link": "/app/invoices",
        })
    unmatched_bank = sum(1 for tx in bank_txs if tx.reconciliation_status in ("Unmatched", "Possible Match", "Amount Mismatch"))
    if unmatched_bank > 0:
        alerts.append({
            "severity": "info",
            "title": f"{unmatched_bank} Bank Transactions Need Reconciliation",
            "detail": "Review suggested matches or match unmatched bank entries to invoices.",
            "link": "/app/reconciliation",
        })

    return {
        "has_data": bool(invoices or expenses or bank_txs),
        "kpis": {
            "total_invoices": total_invoices,
            "total_expenses": round(total_expenses_amount, 2),
            "outstanding_receivables": round(outstanding_receivables, 2),
            "pending_payables": round(pending_payables, 2),
            "total_revenue_recorded": round(total_revenue_recorded, 2),
            "estimated_cash_position": round(estimated_cash_position, 2),
        },
        "invoice_stats": {
            "total": total_invoices,
            "review_required": review_required_count,
            "approved_or_paid": approved_or_paid,
            "overdue": overdue_count,
        },
        "charts": {
            "monthly_revenue_vs_expenses": monthly_series,
            "expense_category_distribution": expense_by_category,
            "invoice_status_distribution": invoice_status_distribution,
            "cash_flow_trend": [{"month": m["month"], "net_cash_flow": m["net_cash_flow"]} for m in monthly_series],
        },
        "recent_transactions": recent_transactions,
        "upcoming_deadlines": upcoming_deadlines[:6],
        "alerts": alerts,
    }


def analyze_gst_intelligence(db: Session, business: Business) -> Dict[str, Any]:
    """
    Analyze recorded invoices for Indian GST consistency.
    Clearly distinguishes format/checksum validation & arithmetic checks from official GSTN verification.
    """
    invoices = db.query(Invoice).filter(
        Invoice.business_id == business.id,
        Invoice.status != "Rejected",
    ).all()

    biz_gstin_valid, biz_state, biz_gstin_err = validate_gstin(business.gstin)
    biz_state_code = business.gstin.strip()[:2] if business.gstin and len(business.gstin.strip()) >= 2 else None

    input_tax = {"cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total": 0.0}
    output_tax = {"cgst": 0.0, "sgst": 0.0, "igst": 0.0, "total": 0.0}
    issues: List[Dict[str, Any]] = []
    invoice_checks: List[Dict[str, Any]] = []

    for inv in invoices:
        c = _f(inv.cgst)
        s = _f(inv.sgst)
        i = _f(inv.igst)
        tot_tax = _f(inv.total_tax) if inv.total_tax is not None else round(c + s + i, 2)

        if inv.invoice_type == "payable":
            input_tax["cgst"] += c
            input_tax["sgst"] += s
            input_tax["igst"] += i
            input_tax["total"] += tot_tax
        else:
            output_tax["cgst"] += c
            output_tax["sgst"] += s
            output_tax["igst"] += i
            output_tax["total"] += tot_tax

        counterparty_gstin = inv.vendor_gstin if inv.invoice_type == "payable" else inv.buyer_gstin
        gstin_ok, state_name, gstin_err = validate_gstin(counterparty_gstin)

        inv_flags: List[str] = []
        if not counterparty_gstin:
            inv_flags.append("Missing counterparty GSTIN")
        elif not gstin_ok:
            inv_flags.append(f"Invalid GSTIN format/checksum: {gstin_err}")

        arith_ok, arith_msg = validate_invoice_arithmetic(
            _f(inv.subtotal) if inv.subtotal is not None else None,
            c, s, i, tot_tax,
            _f(inv.grand_total) if inv.grand_total is not None else None,
        )
        if arith_ok is False:
            inv_flags.append(arith_msg)

        # Intra-state vs Inter-state tax type check (advisory only)
        if biz_state_code and counterparty_gstin and len(counterparty_gstin.strip()) >= 2:
            party_state_code = counterparty_gstin.strip()[:2]
            if party_state_code == biz_state_code and i > 0 and (c == 0 and s == 0):
                inv_flags.append(
                    f"Same state code ({biz_state_code}) detected, but IGST was recorded instead of CGST+SGST. Review place-of-supply rules."
                )
            elif party_state_code != biz_state_code and (c > 0 or s > 0) and i == 0:
                inv_flags.append(
                    f"Different state codes ({party_state_code} vs {biz_state_code}), but CGST/SGST recorded instead of IGST. Review place-of-supply rules."
                )

        if c > 0 and s > 0 and abs(c - s) > 1.0:
            inv_flags.append("CGST and SGST amounts are unequal.")

        for flag in inv_flags:
            issues.append({
                "invoice_id": inv.id,
                "invoice_number": inv.invoice_number or "Unnumbered",
                "party": inv.vendor_name if inv.invoice_type == "payable" else inv.buyer_name,
                "severity": "warning" if "Missing" in flag or "Review" in flag else "error",
                "issue": flag,
            })

        invoice_checks.append({
            "invoice_id": inv.id,
            "invoice_number": inv.invoice_number or "Unnumbered",
            "invoice_type": inv.invoice_type,
            "party": inv.vendor_name if inv.invoice_type == "payable" else inv.buyer_name,
            "gstin": counterparty_gstin,
            "gstin_format_valid": gstin_ok,
            "gstin_state": state_name,
            "cgst": round(c, 2),
            "sgst": round(s, 2),
            "igst": round(i, 2),
            "total_tax": round(tot_tax, 2),
            "arithmetic_valid": arith_ok,
            "flags": inv_flags,
        })

    return {
        "business_gstin": business.gstin,
        "business_gstin_format_valid": biz_gstin_valid,
        "business_gstin_state": biz_state,
        "business_gstin_note": biz_gstin_err,
        "official_gstn_verification_enabled": False,
        "input_tax_recorded": {k: round(v, 2) for k, v in input_tax.items()},
        "output_tax_recorded": {k: round(v, 2) for k, v in output_tax.items()},
        "net_gst_position": round(output_tax["total"] - input_tax["total"], 2),
        "issues_count": len(issues),
        "issues": issues,
        "invoice_checks": invoice_checks,
        "disclaimers": {
            "format_vs_official": "GSTIN validation checks 15-character structure and mod-36 checksum only. Live GSTN portal registration status is NOT verified unless an authorised GSP/GSTN API is integrated.",
            "arithmetic_vs_compliance": "Arithmetic consistency does not guarantee statutory GST compliance or Input Tax Credit (ITC) eligibility.",
            "professional_advice": "FinPilot AI does not automatically file GST returns. Consult a qualified Chartered Accountant before GSTR-1 / GSTR-3B filing.",
        },
    }


def compute_cash_flow_intelligence(db: Session, business_id: str) -> Dict[str, Any]:
    """Compute recorded cash flows and honest 30/90-day estimate projections."""
    today = date.today()
    invoices = db.query(Invoice).filter(Invoice.business_id == business_id, Invoice.status != "Rejected").all()
    expenses = db.query(Expense).filter(Expense.business_id == business_id, Expense.status != "Rejected").all()

    recorded_income = sum(_f(i.grand_total) for i in invoices if i.invoice_type == "receivable" and i.status == "Paid")
    recorded_expenses = sum(_f(e.total_amount) for e in expenses) + sum(
        _f(i.grand_total) for i in invoices if i.invoice_type == "payable" and i.status == "Paid"
    )
    outstanding_receivables = sum(
        _f(i.grand_total) for i in invoices if i.invoice_type == "receivable" and i.status != "Paid"
    )
    upcoming_payables = sum(
        _f(i.grand_total) for i in invoices if i.invoice_type == "payable" and i.status != "Paid"
    )

    monthly: Dict[str, Dict[str, Any]] = {}
    for inv in invoices:
        d = inv.invoice_date or inv.created_at.date()
        key = d.strftime("%Y-%m")
        row = monthly.setdefault(key, {"month": d.strftime("%b %Y"), "inflow": 0.0, "outflow": 0.0})
        if inv.invoice_type == "receivable" and inv.status == "Paid":
            row["inflow"] += _f(inv.grand_total)
        elif inv.invoice_type == "payable" and inv.status == "Paid":
            row["outflow"] += _f(inv.grand_total)

    for exp in expenses:
        key = exp.expense_date.strftime("%Y-%m")
        row = monthly.setdefault(key, {"month": exp.expense_date.strftime("%b %Y"), "inflow": 0.0, "outflow": 0.0})
        row["outflow"] += _f(exp.total_amount)

    series = []
    for k in sorted(monthly.keys()):
        r = monthly[k]
        series.append({
            "month": r["month"],
            "inflow": round(r["inflow"], 2),
            "outflow": round(r["outflow"], 2),
            "net": round(r["inflow"] - r["outflow"], 2),
        })

    # Require at least 2 distinct months of transactions before generating trend-based forecasts
    if len(series) < 2:
        return {
            "recorded_income": round(recorded_income, 2),
            "recorded_expenses": round(recorded_expenses, 2),
            "outstanding_customer_payments": round(outstanding_receivables, 2),
            "upcoming_supplier_payments": round(upcoming_payables, 2),
            "monthly_cash_flow": series,
            "forecast_available": False,
            "forecast_reason": (
                "Insufficient historical data for reliable 30-day and 90-day forecasts. "
                "At least 2 months of recorded invoices or expenses are required before projecting cash flow."
            ),
            "projections": None,
        }

    avg_monthly_inflow = sum(m["inflow"] for m in series) / len(series)
    avg_monthly_outflow = sum(m["outflow"] for m in series) / len(series)

    # Factor in near-term due receivables/payables
    due_30_in = sum(
        _f(i.grand_total)
        for i in invoices
        if i.invoice_type == "receivable" and i.status != "Paid" and i.due_date and i.due_date <= today + timedelta(days=30)
    )
    due_30_out = sum(
        _f(i.grand_total)
        for i in invoices
        if i.invoice_type == "payable" and i.status != "Paid" and i.due_date and i.due_date <= today + timedelta(days=30)
    )

    est_30_in = round(max(avg_monthly_inflow, due_30_in), 2)
    est_30_out = round(max(avg_monthly_outflow, due_30_out), 2)
    est_90_in = round(avg_monthly_inflow * 3, 2)
    est_90_out = round(avg_monthly_outflow * 3, 2)

    return {
        "recorded_income": round(recorded_income, 2),
        "recorded_expenses": round(recorded_expenses, 2),
        "outstanding_customer_payments": round(outstanding_receivables, 2),
        "upcoming_supplier_payments": round(upcoming_payables, 2),
        "monthly_cash_flow": series,
        "forecast_available": True,
        "forecast_reason": f"Estimated from {len(series)} months of recorded business history plus open invoice due dates.",
        "projections": {
            "label": "ESTIMATE — Historical Average & Open Due Dates",
            "days_30": {
                "estimated_inflow": est_30_in,
                "estimated_outflow": est_30_out,
                "estimated_net": round(est_30_in - est_30_out, 2),
            },
            "days_90": {
                "estimated_inflow": est_90_in,
                "estimated_outflow": est_90_out,
                "estimated_net": round(est_90_in - est_90_out, 2),
            },
        },
    }


def _parse_date_flexible(raw: str) -> Optional[date]:
    raw = (raw or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%y", "%m/%d/%Y"):
        try:
            return datetime.strptime(raw, fmt).date()
        except ValueError:
            continue
    return None


def _parse_amount(raw: str) -> float:
    cleaned = re.sub(r"[₹,\s]", "", str(raw or "0"))
    if not cleaned or cleaned in ("-", "--"):
        return 0.0
    try:
        return abs(float(cleaned))
    except ValueError:
        return 0.0


def ingest_bank_statement_csv(db: Session, business_id: str, csv_bytes: bytes, batch_id: str) -> Dict[str, Any]:
    """Parse bank CSV statement, detect duplicate rows, and run deterministic invoice matching."""
    text = csv_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file has no header row.")

    # Normalize column headers
    field_map = {h.strip().lower(): h for h in reader.fieldnames if h}

    def pick(row: Dict[str, str], keys: List[str]) -> str:
        for k in keys:
            for fk, orig in field_map.items():
                if k in fk:
                    return (row.get(orig) or "").strip()
        return ""

    existing_txs = db.query(BankTransaction).filter(BankTransaction.business_id == business_id).all()
    existing_sig = {
        (tx.transaction_date, round(_f(tx.debit), 2), round(_f(tx.credit), 2), (tx.reference or "").strip().lower(), tx.description.strip().lower())
        for tx in existing_txs
    }

    created_txs: List[BankTransaction] = []
    duplicate_count = 0

    for row in reader:
        raw_date = pick(row, ["date", "txn date", "value date"])
        tx_date = _parse_date_flexible(raw_date)
        if not tx_date:
            continue
        desc = pick(row, ["description", "narration", "particulars", "remarks"]) or "Bank Transaction"
        debit = _parse_amount(pick(row, ["debit", "withdrawal", "dr"]))
        credit = _parse_amount(pick(row, ["credit", "deposit", "cr"]))
        ref = pick(row, ["reference", "utr", "ref", "cheque"]) or None
        bal_raw = pick(row, ["balance", "closing"])
        bal = Decimal(str(_parse_amount(bal_raw))) if bal_raw else None

        sig = (tx_date, round(debit, 2), round(credit, 2), (ref or "").lower(), desc.lower())
        is_dup = sig in existing_sig
        if is_dup:
            duplicate_count += 1
        else:
            existing_sig.add(sig)

        tx = BankTransaction(
            business_id=business_id,
            batch_id=batch_id,
            transaction_date=tx_date,
            description=desc,
            debit=Decimal(str(round(debit, 2))),
            credit=Decimal(str(round(credit, 2))),
            reference=ref,
            balance=bal,
            is_duplicate=is_dup,
            reconciliation_status="Duplicate" if is_dup else "Unmatched",
        )
        db.add(tx)
        created_txs.append(tx)

    db.flush()
    suggestions = match_bank_transactions_to_invoices(db, business_id)
    return {
        "imported_count": len(created_txs),
        "duplicate_count": duplicate_count,
        "suggestions_created": suggestions,
    }


def match_bank_transactions_to_invoices(db: Session, business_id: str) -> int:
    """
    Match unmatched bank transactions with invoices using amount, invoice number,
    vendor/customer name, reference, and date proximity.
    IMPORTANT: Never automatically marks uncertain matches as confirmed ('Approved').
    """
    txs = (
        db.query(BankTransaction)
        .filter(
            BankTransaction.business_id == business_id,
            BankTransaction.is_duplicate == False,
            BankTransaction.reconciliation_status.in_(["Unmatched", "Possible Match", "Amount Mismatch"]),
        )
        .all()
    )
    invoices = (
        db.query(Invoice)
        .filter(
            Invoice.business_id == business_id,
            Invoice.status.in_(["Approved", "Overdue", "Review Required", "Uploaded"]),
        )
        .all()
    )

    existing_pending = {
        (m.bank_transaction_id, m.invoice_id)
        for m in db.query(ReconciliationMatch).filter(ReconciliationMatch.business_id == business_id).all()
    }

    created = 0
    for tx in txs:
        tx_amount = _f(tx.credit) if _f(tx.credit) > 0 else _f(tx.debit)
        is_credit = _f(tx.credit) > 0
        if tx_amount <= 0:
            continue

        haystack = f"{tx.description} {tx.reference or ''}".lower()
        best_invoice = None
        best_score = 0.0
        best_type = "Possible"
        best_reason = ""
        best_diff = 0.0

        for inv in invoices:
            # Match direction: credits correspond to receivables, debits to payables
            if is_credit and inv.invoice_type != "receivable":
                continue
            if not is_credit and inv.invoice_type != "payable":
                continue
            inv_amt = _f(inv.grand_total)
            if inv_amt <= 0:
                continue

            score = 0.0
            reasons = []
            diff = abs(tx_amount - inv_amt)

            if diff < 1.0:
                score += 0.50
                reasons.append(f"Exact amount ₹{inv_amt:,.2f}")
            elif diff / inv_amt <= 0.10:
                score += 0.25
                reasons.append(f"Amount close (diff ₹{diff:,.2f})")

            if inv.invoice_number and inv.invoice_number.strip().lower() in haystack:
                score += 0.35
                reasons.append(f"Invoice number {inv.invoice_number} in bank narration/reference")

            party = (inv.buyer_name if is_credit else inv.vendor_name) or ""
            party_tokens = [t for t in re.split(r"\W+", party.lower()) if len(t) >= 4]
            if any(tok in haystack for tok in party_tokens):
                score += 0.15
                reasons.append(f"Party name '{party}' matched")

            if inv.invoice_date and abs((tx.transaction_date - inv.invoice_date).days) <= 45:
                score += 0.05
                reasons.append("Date within 45 days")

            if score > best_score and score >= 0.40:
                best_score = min(0.99, score)
                best_invoice = inv
                best_diff = round(diff, 2)
                if diff >= 1.0:
                    best_type = "Amount Mismatch"
                elif best_score >= 0.85:
                    best_type = "Exact"
                else:
                    best_type = "Possible"
                best_reason = "; ".join(reasons)

        if best_invoice and (tx.id, best_invoice.id) not in existing_pending:
            match = ReconciliationMatch(
                business_id=business_id,
                bank_transaction_id=tx.id,
                invoice_id=best_invoice.id,
                match_type=best_type,
                confidence_score=Decimal(str(round(best_score, 3))),
                match_reason=best_reason,
                amount_difference=Decimal(str(best_diff)),
                status="Suggested",  # Always requires human approval
            )
            db.add(match)
            tx.reconciliation_status = "Amount Mismatch" if best_type == "Amount Mismatch" else "Possible Match"
            existing_pending.add((tx.id, best_invoice.id))
            created += 1

    return created


def generate_report_payload(
    db: Session,
    business: Business,
    report_type: str,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    """Generate management summary reports from verified database records."""
    disclaimer = (
        "Management Summary Only: Figures are compiled from recorded workspace transactions and "
        "do not constitute audited financial statements or statutory tax filings."
    )

    inv_q = db.query(Invoice).filter(Invoice.business_id == business.id, Invoice.status != "Rejected")
    exp_q = db.query(Expense).filter(Expense.business_id == business.id, Expense.status != "Rejected")

    if start_date:
        inv_q = inv_q.filter(Invoice.invoice_date >= start_date)
        exp_q = exp_q.filter(Expense.expense_date >= start_date)
    if end_date:
        inv_q = inv_q.filter(Invoice.invoice_date <= end_date)
        exp_q = exp_q.filter(Expense.expense_date <= end_date)

    invoices = inv_q.all()
    expenses = exp_q.all()

    rows: List[Dict[str, Any]] = []
    summary: Dict[str, Any] = {}

    if report_type == "profit_and_loss":
        rev = sum(_f(i.grand_total) for i in invoices if i.invoice_type == "receivable")
        cogs_payables = sum(_f(i.grand_total) for i in invoices if i.invoice_type == "payable")
        opex = sum(_f(e.total_amount) for e in expenses)
        net = rev - cogs_payables - opex
        summary = {
            "recorded_revenue": round(rev, 2),
            "recorded_payable_bills": round(cogs_payables, 2),
            "recorded_operating_expenses": round(opex, 2),
            "net_operating_surplus": round(net, 2),
        }
        rows = [
            {"line_item": "Recorded Sales / Receivable Invoices", "amount_inr": round(rev, 2)},
            {"line_item": "Recorded Supplier Payable Invoices", "amount_inr": round(-cogs_payables, 2)},
            {"line_item": "Recorded Operating Expenses", "amount_inr": round(-opex, 2)},
            {"line_item": "Net Management Surplus / (Deficit)", "amount_inr": round(net, 2)},
        ]
    elif report_type == "expenses":
        summary = {"count": len(expenses), "total_inr": round(sum(_f(e.total_amount) for e in expenses), 2)}
        rows = [
            {
                "date": e.expense_date.strftime("%d/%m/%Y"),
                "title": e.title,
                "vendor": e.vendor_name or "-",
                "category": e.category,
                "amount_inr": round(_f(e.amount), 2),
                "tax_inr": round(_f(e.tax_amount), 2),
                "total_inr": round(_f(e.total_amount), 2),
                "status": e.status,
            }
            for e in expenses
        ]
    elif report_type in ("invoices", "receivables", "payables"):
        filtered = invoices
        if report_type == "receivables":
            filtered = [i for i in invoices if i.invoice_type == "receivable" and i.status != "Paid"]
        elif report_type == "payables":
            filtered = [i for i in invoices if i.invoice_type == "payable" and i.status != "Paid"]
        summary = {"count": len(filtered), "total_inr": round(sum(_f(i.grand_total) for i in filtered), 2)}
        rows = [
            {
                "invoice_number": i.invoice_number or "-",
                "type": i.invoice_type,
                "party": (i.buyer_name if i.invoice_type == "receivable" else i.vendor_name) or "-",
                "invoice_date": i.invoice_date.strftime("%d/%m/%Y") if i.invoice_date else "-",
                "due_date": i.due_date.strftime("%d/%m/%Y") if i.due_date else "-",
                "tax_inr": round(_f(i.total_tax), 2),
                "grand_total_inr": round(_f(i.grand_total), 2),
                "status": i.status,
            }
            for i in filtered
        ]
    elif report_type == "supplier_spending":
        spend: Dict[str, Dict[str, Any]] = {}
        for i in invoices:
            if i.invoice_type == "payable":
                key = i.vendor_name or "Unknown Supplier"
                s = spend.setdefault(key, {"supplier": key, "invoice_count": 0, "total_billed_inr": 0.0, "outstanding_inr": 0.0})
                s["invoice_count"] += 1
                s["total_billed_inr"] += _f(i.grand_total)
                if i.status != "Paid":
                    s["outstanding_inr"] += _f(i.grand_total)
        rows = sorted(
            [{k: (round(v, 2) if isinstance(v, float) else v) for k, v in val.items()} for val in spend.values()],
            key=lambda x: x["total_billed_inr"],
            reverse=True,
        )
        summary = {"supplier_count": len(rows), "total_billed_inr": round(sum(r["total_billed_inr"] for r in rows), 2)}
    elif report_type == "gst_summary":
        gst = analyze_gst_intelligence(db, business)
        summary = {
            "input_tax_inr": gst["input_tax_recorded"]["total"],
            "output_tax_inr": gst["output_tax_recorded"]["total"],
            "net_gst_position_inr": gst["net_gst_position"],
            "flagged_issues": gst["issues_count"],
        }
        rows = gst["invoice_checks"]
    elif report_type == "reconciliation":
        txs = db.query(BankTransaction).filter(BankTransaction.business_id == business.id).all()
        summary = {
            "total_transactions": len(txs),
            "matched": sum(1 for t in txs if t.reconciliation_status == "Matched"),
            "unmatched": sum(1 for t in txs if t.reconciliation_status == "Unmatched"),
            "pending_review": sum(1 for t in txs if t.reconciliation_status in ("Possible Match", "Amount Mismatch")),
        }
        rows = [
            {
                "date": t.transaction_date.strftime("%d/%m/%Y"),
                "description": t.description,
                "reference": t.reference or "-",
                "debit_inr": round(_f(t.debit), 2),
                "credit_inr": round(_f(t.credit), 2),
                "status": t.reconciliation_status,
            }
            for t in txs
        ]

    return {
        "report_type": report_type,
        "business_name": business.name,
        "period_start": start_date.isoformat() if start_date else None,
        "period_end": end_date.isoformat() if end_date else None,
        "summary": summary,
        "rows": rows,
        "disclaimer": disclaimer,
    }

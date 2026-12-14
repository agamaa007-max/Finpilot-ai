import csv
import io
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context
from app.core.security import rate_limiter
from app.database.session import get_db
from app.schemas.schemas import AssistantChatRequest, AssistantChatResponse
from app.services.ai_service import answer_finance_question
from app.services.finance_service import (
    analyze_gst_intelligence,
    compute_cash_flow_intelligence,
    generate_report_payload,
)

router = APIRouter(tags=["Financial Intelligence"])

ALLOWED_REPORT_TYPES = {
    "profit_and_loss",
    "expenses",
    "invoices",
    "receivables",
    "payables",
    "supplier_spending",
    "gst_summary",
    "reconciliation",
}


@router.get("/gst/analysis")
def get_gst_analysis(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    return analyze_gst_intelligence(db, ctx.business)


@router.get("/cash-flow")
def get_cash_flow(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    return compute_cash_flow_intelligence(db, ctx.business.id)


@router.post("/assistant/chat", response_model=AssistantChatResponse)
def assistant_chat(
    payload: AssistantChatRequest,
    request: Request,
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    rate_limiter.check(request, bucket="ai_assistant", limit=40)
    res = answer_finance_question(
        db=db,
        business_id=ctx.business.id,
        business_name=ctx.business.name,
        question=payload.question,
        history=payload.history,
    )
    return AssistantChatResponse(**res)


@router.get("/reports/{report_type}")
def get_report(
    report_type: str,
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    export_format: str = Query(default="json", alias="format"),
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    if report_type not in ALLOWED_REPORT_TYPES:
        raise HTTPException(status_code=404, detail=f"Unknown report type '{report_type}'.")

    payload = generate_report_payload(db, ctx.business, report_type, start_date, end_date)
    if export_format == "csv":
        buf = io.StringIO()
        rows = payload["rows"]
        if rows:
            headers = list(rows[0].keys())
            writer = csv.DictWriter(buf, fieldnames=headers)
            writer.writeheader()
            for r in rows:
                writer.writerow({k: ("; ".join(v) if isinstance(v, list) else v) for k, v in r.items()})
        else:
            buf.write("No records found for selected period\n")
        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="finpilot_{report_type}.csv"'},
        )
    return payload

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import BusinessContext, get_business_context
from app.database.session import get_db
from app.services.finance_service import compute_dashboard_metrics

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("")
def get_dashboard(
    ctx: BusinessContext = Depends(get_business_context),
    db: Session = Depends(get_db),
):
    data = compute_dashboard_metrics(db, ctx.business.id)
    data["business"] = {
        "id": ctx.business.id,
        "name": ctx.business.name,
        "is_demo": ctx.business.is_demo,
        "financial_year": ctx.business.financial_year,
        "currency": ctx.business.default_currency,
    }
    return data

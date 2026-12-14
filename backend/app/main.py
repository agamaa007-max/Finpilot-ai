from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth, businesses, dashboard, expenses, intelligence, invoices, reconciliation, suppliers
from app.core.config import get_settings
from app.database.session import Base, SessionLocal, engine
from app.services.demo_seed import ensure_demo_workspace

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("finpilot")

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Initialize tables automatically in local/SQLite or dev mode if not already migrated
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_demo_workspace(db)
    finally:
        db.close()
    logger.info("FinPilot AI API started (env=%s, postgres=%s)", settings.APP_ENV, settings.is_postgres)
    yield


app = FastAPI(
    title="FinPilot AI API",
    version="1.0.0",
    description="B2B AI Financial Operations Automation Platform for Indian SMEs",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Business-Id"],
)


@app.exception_handler(Exception)
async def safe_global_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal error occurred. Please try again."},
    )


@app.get("/api/v1/health")
def health_check():
    return {
        "status": "ok",
        "service": "FinPilot AI API",
        "supabase_configured": settings.is_supabase_configured,
        "openai_configured": settings.is_openai_configured,
        "database_mode": "postgresql" if settings.is_postgres else "sqlite_local",
    }


API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(businesses.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(invoices.router, prefix=API_PREFIX)
app.include_router(expenses.router, prefix=API_PREFIX)
app.include_router(reconciliation.router, prefix=API_PREFIX)
app.include_router(intelligence.router, prefix=API_PREFIX)
app.include_router(suppliers.router, prefix=API_PREFIX)

import io
import os
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend/ is importable and use an isolated test SQLite DB
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

os.environ["DATABASE_URL"] = "sqlite:///./test_finpilot.db"
os.environ["APP_ENV"] = "development"
os.environ["OPENAI_API_KEY"] = ""
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_ANON_KEY"] = ""

from app.core.config import Settings  # noqa: E402
from app.core.security import validate_gstin  # noqa: E402
from app.database.session import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module", autouse=True)
def setup_test_db():
    test_db = Path("test_finpilot.db")
    if test_db.exists():
        test_db.unlink()
    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    if test_db.exists():
        test_db.unlink()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _register_and_onboard(client: TestClient, email: str, company: str, gstin: str = None):
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password@123", "full_name": "Test Owner"},
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    biz = client.post(
        "/api/v1/businesses",
        headers=headers,
        json={"name": company, "gstin": gstin, "financial_year": "2026-27", "default_currency": "INR"},
    )
    assert biz.status_code == 201, biz.text
    biz_id = biz.json()["id"]
    return {**headers, "X-Business-Id": biz_id}, biz.json()


def test_production_secret_validation():
    with pytest.raises(ValueError):
        Settings(APP_ENV="production", _env_file=None)
    prod = Settings(
        APP_ENV="production",
        APP_SECRET_KEY="a-very-strong-production-secret-key-at-least-32-chars",
        _env_file=None,
    )
    assert prod.APP_ENV == "production"


def test_health_and_gstin_checksum():
    ok, state, err = validate_gstin("27AABCA1234E1ZB")
    assert ok is True
    assert state == "Maharashtra"
    assert err is None

    bad_ok, _, bad_err = validate_gstin("27AABCA1234E1Z9")
    assert bad_ok is False
    assert "checksum" in bad_err.lower()


def test_new_user_clean_dashboard_and_demo_isolation(client: TestClient):
    # Enter demo mode first so demo data exists in DB
    demo = client.post("/api/v1/auth/demo")
    assert demo.status_code == 200
    demo_biz = demo.json()["businesses"][0]
    assert demo_biz["is_demo"] is True

    # Register fresh real user: must have ZERO mixed demo metrics
    headers_a, _ = _register_and_onboard(client, "owner_a@sme.in", "Alpha Traders Pvt Ltd", "27AABCA1234E1ZB")
    dash_a = client.get("/api/v1/dashboard", headers=headers_a)
    assert dash_a.status_code == 200
    body = dash_a.json()
    assert body["has_data"] is False
    assert body["kpis"]["total_invoices"] == 0
    assert body["kpis"]["total_expenses"] == 0.0
    assert body["kpis"]["total_revenue_recorded"] == 0.0


def test_tenant_isolation_and_rbac(client: TestClient):
    headers_a, biz_a = _register_and_onboard(client, "tenant_a@sme.in", "Tenant A Corp")
    headers_b, biz_b = _register_and_onboard(client, "tenant_b@sme.in", "Tenant B Corp")

    # Tenant A creates an invoice
    inv = client.post(
        "/api/v1/invoices",
        headers=headers_a,
        json={
            "invoice_type": "payable",
            "vendor_name": "Steel Co",
            "invoice_number": "INV-A-101",
            "invoice_date": date.today().isoformat(),
            "subtotal": 10000,
            "cgst": 900,
            "sgst": 900,
            "igst": 0,
            "total_tax": 1800,
            "grand_total": 11800,
        },
    )
    assert inv.status_code == 201
    inv_id = inv.json()["id"]

    # Tenant B tries to access Tenant A's workspace header -> 403 Forbidden
    cross_dash = client.get(
        "/api/v1/dashboard",
        headers={"Authorization": headers_b["Authorization"], "X-Business-Id": biz_a["id"]},
    )
    assert cross_dash.status_code == 403

    # Tenant B tries to read Tenant A's invoice using Tenant B's own workspace -> 404 Not Found
    cross_inv = client.get(f"/api/v1/invoices/{inv_id}", headers=headers_b)
    assert cross_inv.status_code == 404

    # Add a Viewer member via secure random invitation token flow and verify RBAC blocks write actions
    add_viewer = client.post(
        "/api/v1/businesses/team",
        headers=headers_a,
        json={"email": "viewer_a@sme.in", "full_name": "Viewer User", "role": "Viewer"},
    )
    assert add_viewer.status_code == 201
    invite_token = add_viewer.json()["dev_invite_token"]
    assert invite_token

    # Invited member sets their own password using the one-time setup token
    set_pw = client.post(
        "/api/v1/auth/reset-password",
        json={"token": invite_token, "new_password": "ViewerStrongPass@2026"},
    )
    assert set_pw.status_code == 200

    viewer_login = client.post(
        "/api/v1/auth/login",
        json={"email": "viewer_a@sme.in", "password": "ViewerStrongPass@2026"},
    )
    assert viewer_login.status_code == 200
    viewer_headers = {
        "Authorization": f"Bearer {viewer_login.json()['access_token']}",
        "X-Business-Id": biz_a["id"],
    }
    viewer_write = client.post(
        "/api/v1/suppliers",
        headers=viewer_headers,
        json={"supplier_name": "Blocked Supplier"},
    )
    assert viewer_write.status_code == 403


def test_invoice_upload_validation_arithmetic_and_duplicate(client: TestClient):
    headers, _ = _register_and_onboard(client, "inv_test@sme.in", "Invoice Ops Ltd", "27AABCA1234E1ZB")

    # Reject invalid file extension
    bad_file = client.post(
        "/api/v1/invoices/upload",
        headers=headers,
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
        data={"invoice_type": "payable"},
    )
    assert bad_file.status_code == 415

    # Upload valid PNG placeholder without OPENAI_API_KEY -> saves document & honestly reports configuration_required
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    up = client.post(
        "/api/v1/invoices/upload",
        headers=headers,
        files={"file": ("sample_bill.png", png_bytes, "image/png")},
        data={"invoice_type": "payable"},
    )
    assert up.status_code == 200, up.text
    up_json = up.json()
    assert up_json["configuration_required"] is True
    assert up_json["ai_extracted"] is False
    inv_id = up_json["invoice"]["id"]

    # Download preserved original document
    dl = client.get(f"/api/v1/invoices/{inv_id}/file", headers=headers)
    assert dl.status_code == 200
    assert dl.content == png_bytes

    # Manual correction with mismatched math -> arithmetic_valid == False
    patch_bad = client.patch(
        f"/api/v1/invoices/{inv_id}",
        headers=headers,
        json={
            "vendor_name": "Kaveri Pack",
            "invoice_number": "KP-001",
            "subtotal": 10000,
            "cgst": 900,
            "sgst": 900,
            "igst": 0,
            "total_tax": 1800,
            "grand_total": 15000,
        },
    )
    assert patch_bad.status_code == 200
    assert patch_bad.json()["arithmetic_valid"] is False

    # Create duplicate invoice -> duplicate_warning == True
    dup = client.post(
        "/api/v1/invoices",
        headers=headers,
        json={
            "invoice_type": "payable",
            "vendor_name": "Kaveri Pack",
            "invoice_number": "KP-001",
            "invoice_date": date.today().isoformat(),
            "subtotal": 10000,
            "cgst": 900,
            "sgst": 900,
            "igst": 0,
            "total_tax": 1800,
            "grand_total": 11800,
        },
    )
    assert dup.status_code == 201
    assert dup.json()["duplicate_warning"] is True

    # Audit history recorded
    hist = client.get(f"/api/v1/invoices/{inv_id}/history", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()) >= 2


def test_expenses_reconciliation_gst_cashflow_reports_suppliers(client: TestClient):
    headers, _ = _register_and_onboard(client, "ops_full@sme.in", "Bharat Distributors Pvt Ltd", "27AABCA1234E1ZB")

    # Supplier CRUD
    sup = client.post(
        "/api/v1/suppliers",
        headers=headers,
        json={"supplier_name": "Ramesh", "company_name": "Apex Steel", "gstin": "27AAACB1234C1ZF"},
    )
    assert sup.status_code == 201
    sup_id = sup.json()["id"]

    # Payable invoice in month 1 & month 2
    d1 = (date.today() - timedelta(days=40)).isoformat()
    d2 = date.today().isoformat()
    inv = client.post(
        "/api/v1/invoices",
        headers=headers,
        json={
            "invoice_type": "payable",
            "supplier_id": sup_id,
            "vendor_name": "Apex Steel",
            "vendor_gstin": "27AAACB1234C1ZF",
            "invoice_number": "APX-500",
            "invoice_date": d2,
            "subtotal": 50000,
            "cgst": 4500,
            "sgst": 4500,
            "igst": 0,
            "total_tax": 9000,
            "grand_total": 59000,
            "status": "Approved",
        },
    )
    assert inv.status_code == 201
    inv_id = inv.json()["id"]

    # Two months of expenses so cash flow forecast becomes available
    for dt_str, amt in [(d1, 15000), (d2, 20000)]:
        exp = client.post(
            "/api/v1/expenses",
            headers=headers,
            json={
                "title": "Logistics Freight",
                "vendor_name": "Apex Steel",
                "category": "Transportation",
                "amount": amt,
                "tax_amount": 0,
                "expense_date": dt_str,
            },
        )
        assert exp.status_code == 201

    # Bank CSV reconciliation upload
    csv_data = (
        "Date,Description,Reference,Debit,Credit\n"
        f"{date.today().strftime('%d/%m/%Y')},NEFT DR APEX STEEL APX-500,UTR550011,59000,0\n"
    ).encode("utf-8")
    rec_up = client.post(
        "/api/v1/reconciliation/upload-csv",
        headers=headers,
        files={"file": ("bank.csv", csv_data, "text/csv")},
    )
    assert rec_up.status_code == 200
    assert rec_up.json()["imported_count"] == 1
    assert rec_up.json()["suggestions_created"] == 1

    # Verify match is Suggested (NOT auto-confirmed!)
    ws = client.get("/api/v1/reconciliation", headers=headers).json()
    match = ws["matches"][0]
    assert match["status"] == "Suggested"

    # Human approves match -> Invoice becomes Paid
    rev = client.post(
        f"/api/v1/reconciliation/matches/{match['id']}/review",
        headers=headers,
        json={"decision": "Approved"},
    )
    assert rev.status_code == 200
    inv_after = client.get(f"/api/v1/invoices/{inv_id}", headers=headers).json()
    assert inv_after["status"] == "Paid"

    # GST analysis
    gst = client.get("/api/v1/gst/analysis", headers=headers)
    assert gst.status_code == 200
    assert gst.json()["input_tax_recorded"]["total"] == 9000.0
    assert gst.json()["official_gstn_verification_enabled"] is False

    # Cash flow projections available with 2 months
    cf = client.get("/api/v1/cash-flow", headers=headers)
    assert cf.status_code == 200
    assert cf.json()["forecast_available"] is True

    # CSV Report export
    rep_csv = client.get("/api/v1/reports/profit_and_loss?format=csv", headers=headers)
    assert rep_csv.status_code == 200
    assert "Net Management Surplus" in rep_csv.text

    # AI Assistant honest response without OpenAI key
    chat = client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"question": "What were my total expenses this month?"},
    )
    assert chat.status_code == 200
    assert chat.json()["configuration_required"] is True
    assert chat.json()["ai_powered"] is False

from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.entities import (
    BankTransaction,
    Business,
    BusinessMember,
    BusinessSettings,
    Customer,
    Expense,
    Invoice,
    InvoiceItem,
    Notification,
    Profile,
    ReconciliationMatch,
    Supplier,
)
from app.services.audit_service import record_audit

DEMO_USER_ID = "00000000-0000-4000-8000-000000000001"
DEMO_BUSINESS_ID = "00000000-0000-4000-8000-000000000002"
DEMO_EMAIL = "demo@finpilot.ai"


def ensure_demo_workspace(db: Session) -> Business:
    """
    Create or return the isolated Demo Business workspace (is_demo=True).
    Demo sample records are strictly isolated from all registered customer workspaces.
    """
    existing = db.query(Business).filter(Business.id == DEMO_BUSINESS_ID).first()
    if existing:
        return existing

    demo_user = db.query(Profile).filter(Profile.id == DEMO_USER_ID).first()
    if not demo_user:
        demo_user = Profile(
            id=DEMO_USER_ID,
            email=DEMO_EMAIL,
            password_hash=hash_password("Demo@FinPilot2026"),
            full_name="Aarav Mehta (Demo CFO)",
            phone="+91 98200 12345",
        )
        db.add(demo_user)
        db.flush()

    business = Business(
        id=DEMO_BUSINESS_ID,
        name="Apex Precision Components Pvt Ltd [DEMO]",
        business_email="finance@apexdemo.in",
        phone="+91 22 4001 8899",
        gstin="27AABCA1234E1ZB",
        business_type="Private Limited",
        industry="Manufacturing & Wholesale",
        address="Plot B-14, MIDC Chakan Industrial Area, Pune, Maharashtra 410501",
        financial_year="2026-27",
        default_currency="INR",
        is_demo=True,
        created_by=demo_user.id,
    )
    db.add(business)
    db.flush()

    db.add(
        BusinessMember(
            business_id=business.id,
            user_id=demo_user.id,
            role="Owner",
            status="active",
        )
    )
    db.add(BusinessSettings(business_id=business.id))

    # Suppliers (valid GSTIN checksums + one missing GSTIN for GST Intelligence alerts)
    sup1 = Supplier(
        business_id=business.id,
        supplier_name="Rajesh Sharma",
        company_name="Bharat Steel & Alloys Ltd",
        email="billing@bharatsteel.in",
        phone="+91 98111 22334",
        gstin="27AAACB1234C1ZF",
        address="Taloja Industrial Estate, Navi Mumbai, Maharashtra",
    )
    sup2 = Supplier(
        business_id=business.id,
        supplier_name="Priya Nair",
        company_name="Kaveri Packaging Solutions",
        email="accounts@kaveripack.in",
        phone="+91 98450 55667",
        gstin="29AABCK5678D1ZB",
        address="Peenya Industrial Area, Bengaluru, Karnataka",
    )
    sup3 = Supplier(
        business_id=business.id,
        supplier_name="Vikram Patel",
        company_name="SwiftFreight Logistics LLP",
        email="dispatch@swiftfreight.in",
        phone="+91 98250 77889",
        gstin=None,  # Intentionally missing to demonstrate GST alert
        address="Narol Logistics Park, Ahmedabad, Gujarat",
    )
    sup4 = Supplier(
        business_id=business.id,
        supplier_name="Ananya Iyer",
        company_name="CloudLedger SaaS India",
        email="invoices@cloudledger.in",
        phone="+91 44 2255 9900",
        gstin="33AAACC9012F1Z7",
        address="Tidel Park, Taramani, Chennai, Tamil Nadu",
    )
    db.add_all([sup1, sup2, sup3, sup4])
    db.flush()

    cust1 = Customer(
        business_id=business.id,
        customer_name="Mahindra Industrial Distributors",
        company_name="Mahindra Industrial Distributors Pvt Ltd",
        email="ap@mahindraind-demo.in",
        gstin="27AAACM4455K1ZA",
        address="Andheri East, Mumbai, Maharashtra",
    )
    cust2 = Customer(
        business_id=business.id,
        customer_name="Deccan Auto Ancillaries",
        company_name="Deccan Auto Ancillaries Ltd",
        email="finance@deccanauto-demo.in",
        gstin="36AAACD7788L1Z0",
        address="Balanagar, Hyderabad, Telangana",
    )
    db.add_all([cust1, cust2])
    db.flush()

    today = date.today()

    # Invoices (Payable & Receivable across 4 months for meaningful charts)
    inv_r1 = Invoice(
        business_id=business.id,
        customer_id=cust1.id,
        invoice_type="receivable",
        vendor_name="Apex Precision Components Pvt Ltd [DEMO]",
        vendor_gstin="27AABCA1234E1ZB",
        buyer_name="Mahindra Industrial Distributors Pvt Ltd",
        buyer_gstin="27AAACM4455K1ZA",
        invoice_number="SALE-2026-101",
        invoice_date=today - timedelta(days=75),
        due_date=today - timedelta(days=45),
        subtotal=Decimal("420000.00"),
        cgst=Decimal("37800.00"),
        sgst=Decimal("37800.00"),
        igst=Decimal("0.00"),
        total_tax=Decimal("75600.00"),
        grand_total=Decimal("495600.00"),
        currency="INR",
        payment_terms="Net 30",
        status="Paid",
        confidence_score=Decimal("0.980"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_r2 = Invoice(
        business_id=business.id,
        customer_id=cust2.id,
        invoice_type="receivable",
        vendor_name="Apex Precision Components Pvt Ltd [DEMO]",
        vendor_gstin="27AABCA1234E1ZB",
        buyer_name="Deccan Auto Ancillaries Ltd",
        buyer_gstin="36AAACD7788L1Z0",
        invoice_number="SALE-2026-102",
        invoice_date=today - timedelta(days=40),
        due_date=today - timedelta(days=10),
        subtotal=Decimal("350000.00"),
        cgst=Decimal("0.00"),
        sgst=Decimal("0.00"),
        igst=Decimal("63000.00"),
        total_tax=Decimal("63000.00"),
        grand_total=Decimal("413000.00"),
        currency="INR",
        payment_terms="Net 30",
        status="Overdue",
        confidence_score=Decimal("0.960"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_r3 = Invoice(
        business_id=business.id,
        customer_id=cust1.id,
        invoice_type="receivable",
        vendor_name="Apex Precision Components Pvt Ltd [DEMO]",
        vendor_gstin="27AABCA1234E1ZB",
        buyer_name="Mahindra Industrial Distributors Pvt Ltd",
        buyer_gstin="27AAACM4455K1ZA",
        invoice_number="SALE-2026-103",
        invoice_date=today - timedelta(days=12),
        due_date=today + timedelta(days=18),
        subtotal=Decimal("510000.00"),
        cgst=Decimal("45900.00"),
        sgst=Decimal("45900.00"),
        igst=Decimal("0.00"),
        total_tax=Decimal("91800.00"),
        grand_total=Decimal("601800.00"),
        currency="INR",
        payment_terms="Net 30",
        status="Approved",
        confidence_score=Decimal("0.970"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_p1 = Invoice(
        business_id=business.id,
        supplier_id=sup1.id,
        invoice_type="payable",
        vendor_name="Bharat Steel & Alloys Ltd",
        vendor_gstin="27AAACB1234C1ZF",
        buyer_name="Apex Precision Components Pvt Ltd [DEMO]",
        buyer_gstin="27AABCA1234E1ZB",
        invoice_number="BSAL-8841",
        invoice_date=today - timedelta(days=25),
        due_date=today + timedelta(days=5),
        subtotal=Decimal("185000.00"),
        cgst=Decimal("16650.00"),
        sgst=Decimal("16650.00"),
        igst=Decimal("0.00"),
        total_tax=Decimal("33300.00"),
        grand_total=Decimal("218300.00"),
        currency="INR",
        payment_terms="Net 30",
        status="Approved",
        confidence_score=Decimal("0.955"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_p2 = Invoice(
        business_id=business.id,
        supplier_id=sup2.id,
        invoice_type="payable",
        vendor_name="Kaveri Packaging Solutions",
        vendor_gstin="29AABCK5678D1ZB",
        buyer_name="Apex Precision Components Pvt Ltd [DEMO]",
        buyer_gstin="27AABCA1234E1ZB",
        invoice_number="KPS-2026-312",
        invoice_date=today - timedelta(days=18),
        due_date=today - timedelta(days=3),
        subtotal=Decimal("64000.00"),
        cgst=Decimal("0.00"),
        sgst=Decimal("0.00"),
        igst=Decimal("11520.00"),
        total_tax=Decimal("11520.00"),
        grand_total=Decimal("75520.00"),
        currency="INR",
        payment_terms="Net 15",
        status="Overdue",
        confidence_score=Decimal("0.940"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_p3 = Invoice(
        business_id=business.id,
        supplier_id=sup3.id,
        invoice_type="payable",
        vendor_name="SwiftFreight Logistics LLP",
        vendor_gstin=None,
        buyer_name="Apex Precision Components Pvt Ltd [DEMO]",
        buyer_gstin="27AABCA1234E1ZB",
        invoice_number="SFL-909",
        invoice_date=today - timedelta(days=5),
        due_date=today + timedelta(days=10),
        subtotal=Decimal("42000.00"),
        cgst=Decimal("3780.00"),
        sgst=Decimal("3780.00"),
        igst=Decimal("0.00"),
        total_tax=Decimal("7560.00"),
        grand_total=Decimal("49560.00"),
        currency="INR",
        payment_terms="Net 15",
        status="Review Required",
        confidence_score=Decimal("0.820"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    inv_p4 = Invoice(
        business_id=business.id,
        supplier_id=sup4.id,
        invoice_type="payable",
        vendor_name="CloudLedger SaaS India",
        vendor_gstin="33AAACC9012F1Z7",
        buyer_name="Apex Precision Components Pvt Ltd [DEMO]",
        buyer_gstin="27AABCA1234E1ZB",
        invoice_number="CL-4410",
        invoice_date=today - timedelta(days=55),
        due_date=today - timedelta(days=40),
        subtotal=Decimal("25000.00"),
        cgst=Decimal("0.00"),
        sgst=Decimal("0.00"),
        igst=Decimal("4500.00"),
        total_tax=Decimal("4500.00"),
        grand_total=Decimal("29500.00"),
        currency="INR",
        payment_terms="Due on receipt",
        status="Paid",
        confidence_score=Decimal("0.990"),
        arithmetic_valid=True,
        created_by=demo_user.id,
    )
    db.add_all([inv_r1, inv_r2, inv_r3, inv_p1, inv_p2, inv_p3, inv_p4])
    db.flush()

    db.add_all([
        InvoiceItem(
            business_id=business.id,
            invoice_id=inv_p1.id,
            description="CRCA Cold Rolled Steel Sheets (Grade IS 513)",
            hsn_sac="7209",
            quantity=Decimal("2500"),
            unit_price=Decimal("74.00"),
            taxable_amount=Decimal("185000.00"),
            gst_rate=Decimal("18.0"),
            total_amount=Decimal("218300.00"),
        ),
        InvoiceItem(
            business_id=business.id,
            invoice_id=inv_p2.id,
            description="5-Ply Corrugated Export Cartons",
            hsn_sac="4819",
            quantity=Decimal("800"),
            unit_price=Decimal("80.00"),
            taxable_amount=Decimal("64000.00"),
            gst_rate=Decimal("18.0"),
            total_amount=Decimal("75520.00"),
        ),
    ])

    # Expenses across months & categories
    demo_expenses = [
        ("Monthly Factory Payroll", "Staff Payroll", "Salaries", "245000.00", "0.00", 70),
        ("MIDC Unit Rent - Oct", "MIDC Industrial Lessor", "Rent", "85000.00", "15300.00", 65),
        ("MSEDCL Industrial Power", "MSEDCL", "Electricity", "48500.00", "0.00", 60),
        ("Monthly Factory Payroll", "Staff Payroll", "Salaries", "248000.00", "0.00", 38),
        ("MIDC Unit Rent - Nov", "MIDC Industrial Lessor", "Rent", "85000.00", "15300.00", 35),
        ("Raw Aluminum Billet Purchase", "Bharat Steel & Alloys Ltd", "Raw materials", "132000.00", "23760.00", 28),
        ("MSEDCL Industrial Power", "MSEDCL", "Electricity", "51200.00", "0.00", 20),
        ("Freight & Fleet Dispatch", "SwiftFreight Logistics LLP", "Transportation", "28400.00", "5112.00", 14),
        ("ERP & Cloud Subscriptions", "CloudLedger SaaS India", "Software", "25000.00", "4500.00", 9),
        ("CA Audit & GST Retainer", "Deshmukh & Co Chartered Accountants", "Professional services", "35000.00", "6300.00", 4),
    ]
    for title, vendor, cat, amt, tax, days_ago in demo_expenses:
        a = Decimal(amt)
        t = Decimal(tax)
        db.add(
            Expense(
                business_id=business.id,
                title=title,
                vendor_name=vendor,
                category=cat,
                amount=a,
                tax_amount=t,
                total_amount=a + t,
                expense_date=today - timedelta(days=days_ago),
                payment_method="NEFT / Bank Transfer",
                status="Approved" if days_ago > 10 else "Pending",
                ai_categorized=True,
                ai_confidence=Decimal("0.93"),
                created_by=demo_user.id,
            )
        )

    # Bank Transactions & Suggested Reconciliation Matches
    tx1 = BankTransaction(
        business_id=business.id,
        transaction_date=today - timedelta(days=44),
        description="NEFT CR MAHINDRA INDUSTRIAL SALE-2026-101",
        debit=Decimal("0.00"),
        credit=Decimal("495600.00"),
        reference="UTR99881122",
        reconciliation_status="Matched",
    )
    tx2 = BankTransaction(
        business_id=business.id,
        transaction_date=today - timedelta(days=39),
        description="IMPS DR CLOUDLEDGER SAAS INV CL-4410",
        debit=Decimal("29500.00"),
        credit=Decimal("0.00"),
        reference="IMPS441099",
        reconciliation_status="Matched",
    )
    tx3 = BankTransaction(
        business_id=business.id,
        transaction_date=today - timedelta(days=2),
        description="RTGS DR BHARAT STEEL ALLOYS BSAL-8841",
        debit=Decimal("218300.00"),
        credit=Decimal("0.00"),
        reference="RTGS884100",
        reconciliation_status="Possible Match",
    )
    tx4 = BankTransaction(
        business_id=business.id,
        transaction_date=today - timedelta(days=1),
        description="NEFT DR KAVERI PACKAGING PART PMT",
        debit=Decimal("70000.00"),
        credit=Decimal("0.00"),
        reference="NEFT31201",
        reconciliation_status="Amount Mismatch",
    )
    tx5 = BankTransaction(
        business_id=business.id,
        transaction_date=today - timedelta(days=1),
        description="ATM / PETTY CASH WITHDRAWAL PUNE",
        debit=Decimal("12000.00"),
        credit=Decimal("0.00"),
        reference="CASH9901",
        reconciliation_status="Unmatched",
    )
    db.add_all([tx1, tx2, tx3, tx4, tx5])
    db.flush()

    db.add_all([
        ReconciliationMatch(
            business_id=business.id,
            bank_transaction_id=tx1.id,
            invoice_id=inv_r1.id,
            match_type="Exact",
            confidence_score=Decimal("0.990"),
            match_reason="Matched invoice number SALE-2026-101 and exact amount ₹4,95,600.00",
            amount_difference=Decimal("0.00"),
            status="Approved",
            reviewed_by=demo_user.id,
        ),
        ReconciliationMatch(
            business_id=business.id,
            bank_transaction_id=tx2.id,
            invoice_id=inv_p4.id,
            match_type="Exact",
            confidence_score=Decimal("0.980"),
            match_reason="Matched invoice number CL-4410 and exact amount ₹29,500.00",
            amount_difference=Decimal("0.00"),
            status="Approved",
            reviewed_by=demo_user.id,
        ),
        ReconciliationMatch(
            business_id=business.id,
            bank_transaction_id=tx3.id,
            invoice_id=inv_p1.id,
            match_type="Possible",
            confidence_score=Decimal("0.940"),
            match_reason="Reference matches BSAL-8841 and amount ₹2,18,300.00 matches invoice total; awaiting human confirmation",
            amount_difference=Decimal("0.00"),
            status="Suggested",
        ),
        ReconciliationMatch(
            business_id=business.id,
            bank_transaction_id=tx4.id,
            invoice_id=inv_p2.id,
            match_type="Amount Mismatch",
            confidence_score=Decimal("0.710"),
            match_reason="Vendor name matches Kaveri Packaging Solutions, but bank debit ₹70,000.00 differs from invoice ₹75,520.00",
            amount_difference=Decimal("5520.00"),
            status="Suggested",
        ),
    ])

    db.add_all([
        Notification(
            business_id=business.id,
            title="2 Overdue Invoices Detected",
            message="SALE-2026-102 (₹4,13,000) and KPS-2026-312 (₹75,520) are past their due dates.",
            severity="warning",
            link="/app/invoices",
        ),
        Notification(
            business_id=business.id,
            title="Missing Vendor GSTIN Flagged",
            message="Invoice SFL-909 from SwiftFreight Logistics LLP has no GSTIN recorded. Review before claiming ITC.",
            severity="warning",
            link="/app/gst",
        ),
        Notification(
            business_id=business.id,
            title="2 Bank Reconciliation Suggestions Ready",
            message="Review and approve suggested matches for Bharat Steel & Kaveri Packaging.",
            severity="info",
            link="/app/reconciliation",
        ),
    ])

    record_audit(
        db,
        business_id=business.id,
        user_id=demo_user.id,
        entity_type="business",
        entity_id=business.id,
        action="demo_workspace_initialized",
        details={"note": "Seeded isolated sample data for demo workspace"},
    )
    db.commit()
    db.refresh(business)
    return business

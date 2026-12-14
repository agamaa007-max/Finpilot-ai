from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ==============================================================================
# Auth & User Schemas
# ==============================================================================
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=32)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    full_name: str
    phone: Optional[str] = None
    avatar_url: Optional[str] = None
    created_at: datetime


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=32)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_mode: str  # "supabase" | "local" | "demo"
    user: ProfileOut
    businesses: List["BusinessSummaryOut"]


# ==============================================================================
# Business & Team Schemas
# ==============================================================================
BusinessRole = Literal["Owner", "Admin", "Finance Manager", "Accountant", "Viewer"]


class BusinessCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    business_email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=32)
    gstin: Optional[str] = Field(default=None, max_length=20)
    business_type: Optional[str] = Field(default=None, max_length=100)
    industry: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=500)
    financial_year: str = Field(default="2026-27", max_length=20)
    default_currency: str = Field(default="INR", max_length=10)


class BusinessUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    business_email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=32)
    gstin: Optional[str] = Field(default=None, max_length=20)
    business_type: Optional[str] = Field(default=None, max_length=100)
    industry: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=500)
    financial_year: Optional[str] = Field(default=None, max_length=20)
    default_currency: Optional[str] = Field(default=None, max_length=10)


class BusinessSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    business_email: Optional[str] = None
    phone: Optional[str] = None
    gstin: Optional[str] = None
    business_type: Optional[str] = None
    industry: Optional[str] = None
    address: Optional[str] = None
    financial_year: str
    default_currency: str
    is_demo: bool
    role: str
    created_at: datetime


class TeamMemberAddRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(default="Team Member", min_length=2, max_length=150)
    role: BusinessRole


class TeamMemberRoleUpdate(BaseModel):
    role: BusinessRole


class TeamMemberOut(BaseModel):
    id: str
    user_id: str
    email: str
    full_name: str
    role: str
    status: str
    invite_pending: bool = False
    dev_invite_token: Optional[str] = None
    created_at: datetime


class BusinessSettingsUpdate(BaseModel):
    email_alerts: Optional[bool] = None
    overdue_reminders: Optional[bool] = None
    gst_mismatch_alerts: Optional[bool] = None
    weekly_digest: Optional[bool] = None
    require_two_step_approval: Optional[bool] = None


class BusinessSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    business_id: str
    email_alerts: bool
    overdue_reminders: bool
    gst_mismatch_alerts: bool
    weekly_digest: bool
    require_two_step_approval: bool


# ==============================================================================
# Supplier & Customer Schemas
# ==============================================================================
class SupplierCreateRequest(BaseModel):
    supplier_name: str = Field(min_length=1, max_length=200)
    company_name: Optional[str] = Field(default=None, max_length=200)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=32)
    gstin: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=1000)


class SupplierUpdateRequest(SupplierCreateRequest):
    supplier_name: Optional[str] = Field(default=None, min_length=1, max_length=200)


class SupplierOut(BaseModel):
    id: str
    business_id: str
    supplier_name: str
    company_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    total_recorded_purchases: float = 0.0
    outstanding_payable: float = 0.0
    invoice_count: int = 0
    created_at: datetime


# ==============================================================================
# Invoice Schemas
# ==============================================================================
InvoiceStatus = Literal[
    "Uploaded", "Processing", "Review Required", "Approved", "Rejected", "Paid", "Overdue"
]
InvoiceType = Literal["payable", "receivable"]


class InvoiceItemIn(BaseModel):
    description: str = Field(min_length=1, max_length=500)
    hsn_sac: Optional[str] = Field(default=None, max_length=20)
    quantity: float = Field(default=1.0, ge=0)
    unit_price: float = Field(default=0.0, ge=0)
    taxable_amount: float = Field(default=0.0, ge=0)
    gst_rate: Optional[float] = Field(default=None, ge=0, le=100)
    total_amount: float = Field(default=0.0, ge=0)


class InvoiceItemOut(InvoiceItemIn):
    id: str


class InvoiceCreateUpdateRequest(BaseModel):
    invoice_type: InvoiceType = "payable"
    supplier_id: Optional[str] = None
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    vendor_gstin: Optional[str] = Field(default=None, max_length=20)
    buyer_name: Optional[str] = Field(default=None, max_length=255)
    buyer_gstin: Optional[str] = Field(default=None, max_length=20)
    invoice_number: Optional[str] = Field(default=None, max_length=100)
    invoice_date: Optional[date] = None
    due_date: Optional[date] = None
    subtotal: Optional[float] = Field(default=None, ge=0)
    cgst: Optional[float] = Field(default=None, ge=0)
    sgst: Optional[float] = Field(default=None, ge=0)
    igst: Optional[float] = Field(default=None, ge=0)
    total_tax: Optional[float] = Field(default=None, ge=0)
    grand_total: Optional[float] = Field(default=None, ge=0)
    currency: str = Field(default="INR", max_length=10)
    payment_terms: Optional[str] = Field(default=None, max_length=255)
    status: Optional[InvoiceStatus] = None
    items: Optional[List[InvoiceItemIn]] = None


class InvoiceOut(BaseModel):
    id: str
    business_id: str
    supplier_id: Optional[str] = None
    invoice_type: str
    vendor_name: Optional[str] = None
    vendor_gstin: Optional[str] = None
    buyer_name: Optional[str] = None
    buyer_gstin: Optional[str] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    due_date: Optional[date] = None
    subtotal: Optional[float] = None
    cgst: Optional[float] = None
    sgst: Optional[float] = None
    igst: Optional[float] = None
    total_tax: Optional[float] = None
    grand_total: Optional[float] = None
    currency: str
    payment_terms: Optional[str] = None
    status: str
    confidence_score: Optional[float] = None
    arithmetic_valid: Optional[bool] = None
    arithmetic_notes: Optional[str] = None
    duplicate_warning: bool
    duplicate_of_id: Optional[str] = None
    file_name: Optional[str] = None
    file_mime: Optional[str] = None
    items: List[InvoiceItemOut] = []
    created_at: datetime
    updated_at: datetime


# ==============================================================================
# Expense Schemas
# ==============================================================================
EXPENSE_CATEGORIES = [
    "Salaries",
    "Rent",
    "Electricity",
    "Transportation",
    "Raw materials",
    "Office supplies",
    "Marketing",
    "Software",
    "Professional services",
    "Other expenses",
]

ExpenseStatus = Literal["Pending", "Approved", "Rejected", "Reimbursed"]


class ExpenseCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    supplier_id: Optional[str] = None
    category: str = Field(min_length=1, max_length=100)
    amount: float = Field(ge=0)
    tax_amount: float = Field(default=0.0, ge=0)
    total_amount: Optional[float] = Field(default=None, ge=0)
    expense_date: date
    payment_method: Optional[str] = Field(default="Bank Transfer", max_length=50)
    notes: Optional[str] = Field(default=None, max_length=1000)


class ExpenseUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    supplier_id: Optional[str] = None
    category: Optional[str] = Field(default=None, min_length=1, max_length=100)
    amount: Optional[float] = Field(default=None, ge=0)
    tax_amount: Optional[float] = Field(default=None, ge=0)
    total_amount: Optional[float] = Field(default=None, ge=0)
    expense_date: Optional[date] = None
    payment_method: Optional[str] = Field(default=None, max_length=50)
    status: Optional[ExpenseStatus] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class ExpenseOut(BaseModel):
    id: str
    business_id: str
    supplier_id: Optional[str] = None
    title: str
    vendor_name: Optional[str] = None
    category: str
    amount: float
    tax_amount: float
    total_amount: float
    expense_date: date
    payment_method: Optional[str] = None
    status: str
    notes: Optional[str] = None
    receipt_name: Optional[str] = None
    ai_categorized: bool
    ai_confidence: Optional[float] = None
    created_at: datetime


# ==============================================================================
# Reconciliation Schemas
# ==============================================================================
class ManualMatchRequest(BaseModel):
    bank_transaction_id: str
    invoice_id: str
    notes: Optional[str] = None


class MatchReviewRequest(BaseModel):
    decision: Literal["Approved", "Rejected"]


# ==============================================================================
# AI Assistant Schemas
# ==============================================================================
class AssistantChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    history: Optional[List[Dict[str, str]]] = None


class AssistantChatResponse(BaseModel):
    answer: str
    data_sources: List[str]
    ai_powered: bool
    configuration_required: bool = False
    disclaimer: str

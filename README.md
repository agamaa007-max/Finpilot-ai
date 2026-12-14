# FinPilot AI — Your Finance Department, Powered by AI

FinPilot AI is a full-stack B2B AI SaaS financial operations platform built for Indian SMEs, manufacturers, wholesale distributors, trading companies, and CA firms.

- **Currency:** INR (`₹`, Indian lakh/crore numbering)
- **Date Format:** `DD/MM/YYYY`
- **Tax Context:** Indian GST (CGST, SGST, IGST, HSN/SAC, GSTIN format & mod-36 checksum validation)

---

## Core Modules

1. **Overview Dashboard** — Real-time database-calculated KPIs, revenue vs. expenses, cash flow trend, expense categories, invoice status distribution, upcoming payment deadlines, and financial alerts.
2. **AI Invoice Intelligence** — Drag-and-drop PDF/JPG/PNG upload, OpenAI structured JSON extraction (returning `null` for missing fields), confidence scores, arithmetic verification, duplicate detection, manual review & edit, original document download, and audit history.
3. **Expense Management** — Manual entry, receipt upload & AI categorization across 10 Indian SME categories, inline category editing, approval workflow, search/filtering, and category-based charts.
4. **Payment Reconciliation** — Bank CSV statement ingestion, duplicate detection, deterministic invoice matching (never auto-confirming uncertain matches), human approve/reject workflow, and manual matching.
5. **GST Intelligence** — 15-character GSTIN format & mod-36 checksum checks, missing GSTIN flags, CGST/SGST vs. IGST classification hints, recorded Input vs. Output tax summaries, and explicit compliance disclaimers.
6. **Cash Flow Intelligence** — Recorded inflows/outflows, outstanding receivables/payables, monthly cash flow chart, and labeled 30-day & 90-day estimate projections (shown only when sufficient history exists).
7. **Reports** — 8 management summary reports (P&L, Expenses, Invoices, Receivables, Payables, Supplier Spending, GST Summary, Reconciliation) with date filters, CSV export, and printable PDF export.
8. **AI Finance Assistant** — Tenant-isolated FinPilot Assistant powered by predefined, validated SQLAlchemy queries (never arbitrary LLM-generated SQL, and never allowed to execute payments).
9. **Supplier Directory** — Full vendor CRUD, GSTIN validation, recorded purchases, outstanding payables, and transaction history.
10. **Settings & RBAC** — User profile, company & GSTIN settings, team management (`Owner`, `Admin`, `Finance Manager`, `Accountant`, `Viewer` enforced on backend), notification preferences, security audit logs, and integration status.

---

## Project Structure

```text
finpilot-ai/
├── frontend/                   # React + Vite + Tailwind CSS + Recharts + Lucide
│   └── src/
│       ├── components/         # Reusable UI primitives
│       ├── context/            # Auth & multi-workspace state
│       ├── layouts/            # Collapsible 10-module sidebar & top navigation
│       ├── pages/              # Landing, Auth, Onboarding, and 10 SaaS modules
│       ├── services/           # Typed REST API client
│       └── utils/              # INR & DD/MM/YYYY formatters
├── backend/                    # Python + FastAPI + Pydantic + SQLAlchemy
│   ├── app/
│   │   ├── api/                # Protected REST routes & tenant/RBAC dependencies
│   │   ├── core/               # Settings, PBKDF2/JWT security, GSTIN validator, rate limiter
│   │   ├── database/           # SQLAlchemy engine & session management
│   │   ├── models/             # 14 relational SQLAlchemy models
│   │   ├── schemas/            # Pydantic v2 validation schemas
│   │   └── services/           # AI extraction, GST, Cash Flow, Reconciliation & Reports
│   ├── tests/                  # Pytest end-to-end integration & security suite
│   └── requirements.txt
├── supabase/
│   ├── migrations/             # PostgreSQL schema (001_initial_schema.sql)
│   └── policies/               # Row Level Security (001_rls_policies.sql)
├── .env.example
└── README.md
```

---

## Quick Start (Local Development)

### 1. Configure Environment Variables

Copy `.env.example` to `backend/.env` and `frontend/.env`:

```powershell
copy .env.example backend\.env
copy .env.example frontend\.env
```

- **Zero-Config Local Testing:** Out of the box, `DATABASE_URL=sqlite:///./finpilot_local.db` lets you test authentication, multi-tenant isolation, invoices, expenses, CSV reconciliation, GST checks, reports, and the isolated Demo Workspace locally without external keys.
- **Production / Full AI & Supabase Mode:** Fill in `DATABASE_URL` (Supabase Postgres), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `OPENAI_API_KEY` inside `backend/.env` (and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `frontend/.env`). **Never** put `OPENAI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env`.

### 2. Run the Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Interactive Swagger API docs will be available at `http://localhost:8000/docs`.

### 3. Run the Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Setting Up Supabase (PostgreSQL, Auth & Storage)

1. Create a project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** and run in order:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/policies/001_rls_policies.sql`
3. In **Storage**, create a private bucket named `finpilot-documents`.
4. Copy from **Project Settings**:
   - **Database URI** (`postgresql+psycopg://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres?sslmode=require`)
   - **Project URL** (`SUPABASE_URL`)
   - **`anon public` key** (`SUPABASE_ANON_KEY`)
   - **`service_role` key** (`SUPABASE_SERVICE_ROLE_KEY`)
   - **JWT Secret** (`SUPABASE_JWT_SECRET`)

---

## Production Cloud Deployment

### 1. Push Code to GitHub
Ensure `.env` files are excluded (`.gitignore` already excludes `.env`, `.venv/`, `node_modules/`, and `*.db`) and push to a private GitHub repository.

### 2. Deploy Backend (Render or Railway)
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:**
  - `APP_ENV=production`
  - `APP_SECRET_KEY=<random-64-char-hex-secret>`
  - `DATABASE_URL=<Supabase postgresql+psycopg://... URI>`
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
  - `SUPABASE_STORAGE_BUCKET=finpilot-documents`
  - `OPENAI_API_KEY=<your-openai-key>`
  - `OPENAI_MODEL=gpt-4o-mini`
  - `CORS_ORIGINS=https://<your-frontend-domain>`
  - `FRONTEND_URL=https://<your-frontend-domain>`
- Verify deployment health at `https://<your-backend-domain>/api/v1/health`.

### 3. Deploy Frontend (Vercel or Netlify)
- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_BASE_URL=https://<your-backend-domain>/api/v1`
  - `VITE_SUPABASE_URL=<your-supabase-url>`
  - `VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>`

### 4. Custom Domain
Point your domain (e.g., `app.yourdomain.com`) via CNAME in Vercel/Netlify, then update `CORS_ORIGINS` and `FRONTEND_URL` on your backend host to match.

---

## Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

```powershell
cd frontend
npm run build
```

---

## Security & Compliance Notes

- **Multi-Tenant Isolation:** Every business record carries `business_id`. Backend dependencies verify `business_members` membership on every request; `X-Business-Id` headers are never trusted without verification.
- **RBAC:** Roles (`Owner`, `Admin`, `Finance Manager`, `Accountant`, `Viewer`) are enforced on FastAPI routes, not only in the UI.
- **AI Safety:** OpenAI structured JSON extraction never invents missing fields (returns `null`). FinPilot Assistant uses predefined, tenant-scoped SQLAlchemy queries only—never model-generated SQL—and cannot approve payments or transfer funds.
- **GST Disclaimers:** GSTIN validation checks 15-character format and mod-36 checksums only. It does not claim live GSTN portal verification or automatic GST return filing.
- **Demo Mode Isolation:** Demo workspace records (`is_demo = true`) are isolated from registered customer businesses.


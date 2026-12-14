import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowLeftRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const FEATURES = [
  {
    icon: FileText,
    title: 'AI Invoice Intelligence',
    desc: 'Extract GSTIN, HSN/SAC, CGST/SGST/IGST, line items, and totals from PDF & scanned invoices with arithmetic & duplicate checks.',
  },
  {
    icon: Receipt,
    title: 'Expense Management',
    desc: 'Upload receipts, auto-categorize across Indian SME heads, enforce approval workflows, and track category-wise spending.',
  },
  {
    icon: ArrowLeftRight,
    title: 'Payment Reconciliation',
    desc: 'Import bank CSV statements, detect duplicates, and match transactions against invoices with human-approved audit trails.',
  },
  {
    icon: ShieldCheck,
    title: 'GST Intelligence',
    desc: 'Validate GSTIN format & checksums, flag missing vendor GSTINs, check CGST/SGST vs IGST splits, and monitor ITC summaries.',
  },
  {
    icon: TrendingUp,
    title: 'Cash Flow Monitoring',
    desc: 'Track receivables, upcoming supplier payables, monthly cash movements, and labeled 30/90-day estimate projections.',
  },
  {
    icon: Bot,
    title: 'FinPilot AI Assistant',
    desc: 'Ask plain-English questions about overdue invoices, top expenses, and unmatched bank entries—strictly scoped to your workspace.',
  },
];

const PRICING = [
  {
    name: 'Starter',
    price: '₹4,999',
    period: '/month',
    desc: 'For growing SMEs automating invoices and expense tracking.',
    features: ['1 Business Workspace', 'Up to 3 Team Users', 'AI Invoice & Receipt Extraction', 'GSTIN Format & Arithmetic Checks', 'CSV & PDF Management Reports'],
  },
  {
    name: 'Professional',
    price: '₹9,999',
    period: '/month',
    popular: true,
    desc: 'For manufacturers, wholesalers & trading companies.',
    features: ['Up to 3 Business Workspaces', 'Up to 10 Team Users with RBAC', 'Bank CSV Reconciliation Engine', 'Cash Flow 30/90-Day Estimates', 'FinPilot AI Assistant'],
  },
  {
    name: 'Business',
    price: '₹19,999',
    period: '/month',
    desc: 'For multi-entity operations and active finance teams.',
    features: ['Up to 10 Business Workspaces', 'Unlimited Team Members & Audit Logs', 'Two-Step Expense Approvals', 'Priority Extraction Throughput', 'Dedicated Onboarding Guidance'],
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: ' pricing',
    desc: 'For CA firms, enterprise distributors & custom ERP workflows.',
    features: ['Multi-Client CA Firm Console', 'Custom Supabase / Cloud Deployment', 'Dedicated Security & Compliance Review', 'Custom Retention & SLA'],
  },
];

const FAQS = [
  {
    q: 'Does FinPilot AI replace our Chartered Accountant or Tally/Zoho Books?',
    a: 'No. FinPilot AI acts as your intelligent finance operations layer—automating invoice capture, reconciliation prep, expense workflows, and GST hygiene checks alongside your accounting system and CA.',
  },
  {
    q: 'Does FinPilot AI verify live GST registration or file GST returns automatically?',
    a: 'No. FinPilot AI performs GSTIN 15-character structure and checksum validation plus tax arithmetic checks. Official GSTN verification requires an authorised GSP/GSTN API, and GST returns are never filed automatically without your CA.',
  },
  {
    q: 'How is our company financial data isolated from other businesses?',
    a: 'Every record is scoped by business_id with backend membership verification, role-based access control (RBAC), and PostgreSQL Row Level Security (RLS) policies in Supabase.',
  },
  {
    q: 'Can the AI assistant execute payments or run arbitrary database queries?',
    a: 'Never. FinPilot Assistant uses predefined, tenant-scoped backend queries only, cannot approve payments or transfer money, and clearly distinguishes database facts from estimates.',
  },
];

export default function LandingPage() {
  const { enterDemoMode, user } = useAuth();
  const navigate = useNavigate();
  const [demoModal, setDemoModal] = useState(false);
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const handleLaunchLiveDemo = async () => {
    setLaunchingDemo(true);
    try {
      await enterDemoMode();
      navigate('/app/overview');
    } catch {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-brand-600 text-white flex items-center justify-center font-bold">
              <BarChart3 className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-navy-900">FinPilot AI</span>
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#how-it-works" className="hover:text-slate-900">How It Works</a>
            <a href="#security" className="hover:text-slate-900">Security</a>
            <a href="#pricing" className="hover:text-slate-900">Pricing</a>
            <a href="#faq" className="hover:text-slate-900">FAQ</a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/app/overview"
                className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link to="/login" className="text-sm font-semibold text-slate-700 hover:text-slate-900 px-3 py-2">
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 shadow-sm"
                >
                  Start Free Trial
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white pt-16 pb-20 border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-brand-700 text-xs font-semibold mb-6">
              <Sparkles className="h-3.5 w-3.5" /> Built for Indian SMEs, Distributors & CA Firms
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-navy-900 leading-[1.1]">
              Your Finance Department, Now Powered by AI.
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-slate-600 leading-relaxed">
              Automate invoices, reconcile transactions, monitor expenses and understand your business finances with one intelligent platform.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-brand-600 text-white font-semibold hover:bg-brand-700 shadow-sm transition-colors"
              >
                Start Free Trial <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                onClick={() => setDemoModal(true)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50 transition-colors"
              >
                Book a Demo
              </button>
              <button
                onClick={handleLaunchLiveDemo}
                disabled={launchingDemo}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-navy-900 text-white font-semibold hover:bg-navy-800 transition-colors"
              >
                {launchingDemo ? 'Loading Demo...' : 'Explore Live Demo Workspace'}
              </button>
            </div>
          </div>

          {/* Hero Dashboard Preview */}
          <div className="mt-14 rounded-2xl border border-slate-200 bg-white shadow-elevated overflow-hidden">
            <div className="bg-navy-900 px-5 py-3 flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="ml-2 font-medium text-white">FinPilot AI — Live Operations Workspace Preview</span>
              </div>
              <span className="text-blue-300 font-medium">Illustrative Interface Preview</span>
            </div>
            <div className="p-6 bg-slate-50 grid grid-cols-1 md:grid-cols-4 gap-4">
              {[
                { label: 'Invoice Automation', val: 'PDF / JPG / PNG', sub: 'Structured GST Extraction' },
                { label: 'Bank Reconciliation', val: 'CSV Smart Match', sub: 'Human-Approved Controls' },
                { label: 'GST Intelligence', val: 'CGST / SGST / IGST', sub: 'Format & Arithmetic Checks' },
                { label: 'AI Finance Assistant', val: 'Tenant-Scoped', sub: 'Grounded in Real DB Records' },
              ].map((card) => (
                <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-card">
                  <p className="text-xs font-medium text-slate-500 uppercase">{card.label}</p>
                  <p className="mt-2 text-lg font-bold text-navy-900">{card.val}</p>
                  <p className="mt-1 text-xs text-brand-600 font-medium">{card.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold text-navy-900">Everything Your Finance Team Needs</h2>
            <p className="mt-3 text-slate-600">
              Purpose-built financial operations modules that work alongside Tally, Zoho Books, or your existing CA workflow.
            </p>
          </div>
          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="p-6 rounded-2xl border border-slate-200 bg-white shadow-card hover:shadow-md transition-shadow">
                  <div className="h-11 w-11 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-navy-900">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 bg-slate-50 border-y border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold text-navy-900">How FinPilot AI Works</h2>
            <p className="mt-3 text-slate-600">Three auditable steps from raw documents to clean management reporting.</p>
          </div>
          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              { step: '01', title: 'Upload Invoices, Receipts & Bank CSVs', desc: 'Drag and drop supplier bills, expense receipts, and bank statements into your isolated company workspace.' },
              { step: '02', title: 'AI Extracts & Checks Consistency', desc: 'OpenAI structured JSON extraction captures GST fields, while deterministic rules check arithmetic, duplicates, and bank matches.' },
              { step: '03', title: 'Review, Approve & Export Reports', desc: 'Your finance team reviews flagged items, approves matches, tracks cash flow, and exports CSV or PDF summaries.' },
            ].map((s) => (
              <div key={s.step} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-card">
                <span className="text-xs font-bold uppercase tracking-widest text-brand-600">Step {s.step}</span>
                <h3 className="mt-2 text-lg font-semibold text-navy-900">{s.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits for SMEs + Security */}
      <section id="security" className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl font-bold text-navy-900">Built for Indian SMEs & CA Practices</h2>
            <p className="mt-4 text-slate-600">
              Eliminate manual spreadsheet entry across manufacturing, wholesale distribution, and trading operations.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-slate-700">
              {[
                'Native INR (₹) lakh/crore formatting & DD/MM/YYYY Indian date standards',
                'CGST, SGST, IGST & HSN/SAC awareness across payable and receivable bills',
                'Role-based access for Owners, Finance Managers, Accountants & Viewers',
                'Full audit log history for every invoice modification and match approval',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-navy-900 text-white rounded-2xl p-8 shadow-elevated">
            <div className="flex items-center gap-3 text-blue-300 text-sm font-semibold">
              <Lock className="h-5 w-5" /> Enterprise-Grade Security & Tenant Isolation
            </div>
            <h3 className="mt-3 text-2xl font-bold">Zero Cross-Tenant Data Leakage</h3>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Every business workspace is isolated using verified JWT authentication, backend membership checks, and PostgreSQL Row Level Security (RLS). We never store bank login credentials or card details, and AI assistants cannot run arbitrary SQL or initiate payments.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20 bg-slate-50 border-t border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-bold text-navy-900">Transparent INR Pricing</h2>
            <p className="mt-3 text-slate-600">
              Proposed plans for Indian SMEs and accounting firms.
            </p>
            <p className="mt-2 inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
              Proposed Plans: Online payment processing and paid subscriptions are not enabled in this release.
            </p>
          </div>
          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {PRICING.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-2xl p-6 bg-white flex flex-col justify-between ${
                  plan.popular ? 'border-2 border-brand-600 shadow-elevated' : 'border border-slate-200 shadow-card'
                }`}
              >
                <div>
                  {plan.popular && (
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-brand-700 mb-3">
                      Most Popular
                    </span>
                  )}
                  <h3 className="text-lg font-bold text-navy-900">{plan.name}</h3>
                  <div className="mt-3 flex items-baseline">
                    <span className="text-3xl font-extrabold text-navy-900">{plan.price}</span>
                    <span className="text-sm text-slate-500 ml-1">{plan.period}</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">{plan.desc}</p>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-brand-600 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/register"
                  className={`mt-6 w-full text-center py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                    plan.popular
                      ? 'bg-brand-600 text-white hover:bg-brand-700'
                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  {plan.name === 'Enterprise' ? 'Contact Sales' : 'Start Free Trial'}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20 bg-white border-t border-slate-200/70">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center text-navy-900">Frequently Asked Questions</h2>
          <div className="mt-10 space-y-3">
            {FAQS.map((item, idx) => (
              <div key={item.q} className="border border-slate-200 rounded-xl overflow-hidden">
                <button
                  onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between font-semibold text-sm text-navy-900 hover:bg-slate-50"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed">{item.a}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-900 text-slate-300 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-white font-bold text-lg">
              <BarChart3 className="h-5 w-5 text-blue-400" /> FinPilot AI
            </div>
            <p className="mt-2 text-xs text-slate-400">Your Finance Department, Powered by AI. Built for Indian Businesses.</p>
          </div>
          <div className="flex flex-wrap gap-6 text-xs">
            <a href="mailto:hello@finpilot.ai" className="hover:text-white">Contact: hello@finpilot.ai</a>
            <a href="#security" className="hover:text-white">Security & Privacy</a>
            <a href="#pricing" className="hover:text-white">Proposed Pricing</a>
            <Link to="/login" className="hover:text-white">Sign In</Link>
          </div>
        </div>
      </footer>

      {/* Book a Demo Modal */}
      {demoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-navy-900">Book a FinPilot AI Demo</h3>
              <button onClick={() => { setDemoModal(false); setDemoSubmitted(false); }} className="p-1 rounded hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            {demoSubmitted ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                  Thank you! Your demo inquiry has been noted. You can also launch the interactive demo workspace right now.
                </p>
                <button
                  onClick={handleLaunchLiveDemo}
                  className="w-full py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
                >
                  Open Live Demo Workspace Now
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setDemoSubmitted(true);
                }}
                className="mt-4 space-y-3"
              >
                <input required placeholder="Your Name" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input required type="email" placeholder="Work Email" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input required placeholder="Company Name" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <button type="submit" className="w-full py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
                  Request Walkthrough
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

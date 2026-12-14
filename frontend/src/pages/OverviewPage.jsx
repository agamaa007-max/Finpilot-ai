import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  FileText,
  IndianRupee,
  Plus,
  Receipt,
  TrendingUp,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, EmptyState, LoadingSpinner, StatCard, StatusBadge } from '../components/UI';
import { formatDateIN, formatINR, formatINRCompact } from '../utils/format';

const PIE_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#64748B'];

export default function OverviewPage() {
  const { activeBusiness } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeBusiness) return;
    setLoading(true);
    setError('');
    api
      .get('/dashboard')
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load dashboard metrics.'))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id]);

  if (loading) return <LoadingSpinner label="Calculating financial metrics from workspace records..." />;
  if (error) return <Banner type="error" title="Dashboard Error">{error}</Banner>;
  if (!data) return null;

  const { kpis, invoice_stats, charts, recent_transactions, upcoming_deadlines, alerts, has_data } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Financial Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time metrics calculated from {activeBusiness?.name} database records
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/app/invoices"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 shadow-sm"
          >
            <UploadCloud className="h-4 w-4" /> Upload Invoice
          </Link>
          <Link
            to="/app/expenses"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" /> Add Expense
          </Link>
        </div>
      </div>

      {/* Empty State Onboarding Guidance for New Users */}
      {!has_data && (
        <EmptyState
          icon={FileText}
          title="Welcome to your clean FinPilot AI workspace"
          description="No invoices, expenses, or bank statements have been recorded yet. Upload your first invoice, add an expense, or import a bank CSV to see live INR analytics and GST checks."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/app/invoices"
                className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
              >
                Upload First Invoice
              </Link>
              <Link
                to="/app/expenses"
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Record First Expense
              </Link>
              <Link
                to="/app/reconciliation"
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Import Bank CSV
              </Link>
            </div>
          }
        />
      )}

      {/* Alerts */}
      {alerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {alerts.map((a, i) => (
            <Banner key={i} type={a.severity} title={a.title}>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <span>{a.detail}</span>
                {a.link && (
                  <Link to={a.link} className="font-semibold underline shrink-0 inline-flex items-center">
                    Review <ArrowUpRight className="h-3.5 w-3.5 ml-0.5" />
                  </Link>
                )}
              </div>
            </Banner>
          ))}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="Total Revenue Recorded"
          value={formatINR(kpis.total_revenue_recorded)}
          subtitle="Receivable invoices (excl. rejected)"
          icon={TrendingUp}
          accent="emerald"
        />
        <StatCard
          title="Total Expenses"
          value={formatINR(kpis.total_expenses)}
          subtitle="Approved & pending recorded expenses"
          icon={Receipt}
          accent="amber"
        />
        <StatCard
          title="Estimated Cash Position"
          value={formatINR(kpis.estimated_cash_position)}
          subtitle="Based on bank statements or paid flows"
          icon={Wallet}
          accent="blue"
        />
        <StatCard
          title="Outstanding Receivables"
          value={formatINR(kpis.outstanding_receivables)}
          subtitle="Unpaid customer invoices"
          icon={IndianRupee}
          accent="blue"
        />
        <StatCard
          title="Pending Payables"
          value={formatINR(kpis.pending_payables)}
          subtitle="Unpaid supplier bills"
          icon={AlertTriangle}
          accent="rose"
        />
        <StatCard
          title="Total Invoices"
          value={String(kpis.total_invoices)}
          subtitle={`${invoice_stats.review_required} review • ${invoice_stats.approved_or_paid} approved/paid • ${invoice_stats.overdue} overdue`}
          icon={FileText}
          accent="slate"
        />
      </div>

      {/* Charts Grid */}
      {has_data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Monthly Revenue vs Expenses */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
            <h3 className="text-sm font-semibold text-navy-900">Monthly Revenue vs Expenses</h3>
            <p className="text-xs text-slate-500 mb-4">Calculated from recorded receivables and expenses (INR)</p>
            <div className="h-64">
              {charts.monthly_revenue_vs_expenses.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No dated monthly records yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.monthly_revenue_vs_expenses}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Cash Flow Trend */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
            <h3 className="text-sm font-semibold text-navy-900">Net Cash Flow Trend</h3>
            <p className="text-xs text-slate-500 mb-4">Monthly net cash movement from paid invoices & expenses</p>
            <div className="h-64">
              {charts.cash_flow_trend.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No monthly cash flow data yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.cash_flow_trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Area
                      type="monotone"
                      dataKey="net_cash_flow"
                      name="Net Cash Flow"
                      stroke="#2563EB"
                      fill="#DBEAFE"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Expense Category Distribution */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
            <h3 className="text-sm font-semibold text-navy-900">Expense Category Distribution</h3>
            <p className="text-xs text-slate-500 mb-4">Breakdown across operational heads</p>
            <div className="h-64">
              {charts.expense_category_distribution.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No expenses recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.expense_category_distribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {charts.expense_category_distribution.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Invoice Status Distribution */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
            <h3 className="text-sm font-semibold text-navy-900">Invoice Status Distribution</h3>
            <p className="text-xs text-slate-500 mb-4">Workflow counts by invoice stage</p>
            <div className="h-64">
              {charts.invoice_status_distribution.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No invoices uploaded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.invoice_status_distribution} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis dataKey="status" type="category" width={120} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Invoices" fill="#0F172A" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-navy-900">Recent Transactions</h3>
            <Link to="/app/invoices" className="text-xs font-medium text-brand-600 hover:underline">
              View All Invoices
            </Link>
          </div>
          {recent_transactions.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No recent transactions recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Party / Description</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recent_transactions.map((tx) => (
                    <tr key={`${tx.kind}-${tx.id}`} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{formatDateIN(tx.date)}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{tx.party}</p>
                        <p className="text-xs text-slate-500">{tx.reference}</p>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{tx.kind}</td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(tx.amount)}
                      </td>
                      <td className="px-5 py-3"><StatusBadge status={tx.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Upcoming Payment Deadlines */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-navy-900">Upcoming & Overdue Deadlines</h3>
          </div>
          {upcoming_deadlines.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No upcoming due dates in the next 30 days.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcoming_deadlines.map((d) => (
                <div key={d.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{d.party}</p>
                    <p className="text-xs text-slate-500">
                      {d.invoice_number} • Due {formatDateIN(d.due_date)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-slate-900">{formatINR(d.amount)}</p>
                    <p className={`text-[11px] font-medium ${d.days_remaining < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                      {d.days_remaining < 0 ? `${Math.abs(d.days_remaining)}d overdue` : `In ${d.days_remaining}d`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

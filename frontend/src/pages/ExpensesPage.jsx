import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Receipt, Search, Trash2, UploadCloud, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, ConfirmDialog, EmptyState, LoadingSpinner, StatCard, StatusBadge } from '../components/UI';
import { formatDateIN, formatINR, formatINRCompact } from '../utils/format';

const CATEGORIES = [
  'Salaries',
  'Rent',
  'Electricity',
  'Transportation',
  'Raw materials',
  'Office supplies',
  'Marketing',
  'Software',
  'Professional services',
  'Other expenses',
];

export default function ExpensesPage() {
  const { activeBusiness } = useAuth();
  const [data, setData] = useState({ items: [], summary: { count: 0, total_amount: 0, by_category: [], by_month: [] } });
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    vendor_name: '',
    category: 'Office supplies',
    amount: '',
    tax_amount: '0',
    expense_date: new Date().toISOString().slice(0, 10),
    payment_method: 'NEFT / Bank Transfer',
    notes: '',
  });
  const [autoCat, setAutoCat] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadExpenses = useCallback(() => {
    if (!activeBusiness) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (categoryFilter !== 'All') params.set('category', categoryFilter);
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());
    api
      .get(`/expenses?${params.toString()}`)
      .then(setData)
      .catch((err) => setBanner({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id, categoryFilter, statusFilter, search]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleReceiptUpload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', file.name.replace(/\.[^.]+$/, ''));
    try {
      const res = await api.post('/expenses/upload-receipt', fd);
      setBanner({ type: res.configuration_required ? 'warning' : 'info', text: res.message });
      const s = res.suggestion || {};
      setForm({
        title: s.title || '',
        vendor_name: s.vendor_name || '',
        category: s.category || 'Other expenses',
        amount: s.amount !== null && s.amount !== undefined ? String(s.amount) : '',
        tax_amount: String(s.tax_amount ?? 0),
        expense_date: s.expense_date || new Date().toISOString().slice(0, 10),
        payment_method: 'NEFT / Bank Transfer',
        notes: '',
      });
      setModalOpen(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/expenses?auto_categorize=${autoCat}`, {
        ...form,
        amount: Number(form.amount),
        tax_amount: Number(form.tax_amount || 0),
      });
      setModalOpen(false);
      setBanner({ type: 'success', text: 'Expense recorded in database.' });
      setForm({
        title: '',
        vendor_name: '',
        category: 'Office supplies',
        amount: '',
        tax_amount: '0',
        expense_date: new Date().toISOString().slice(0, 10),
        payment_method: 'NEFT / Bank Transfer',
        notes: '',
      });
      loadExpenses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await api.patch(`/expenses/${id}`, { status });
      loadExpenses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCategoryChange = async (id, category) => {
    try {
      await api.patch(`/expenses/${id}`, { category });
      loadExpenses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/expenses/${deleteTarget.id}`);
      setDeleteTarget(null);
      loadExpenses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Expense Management</h1>
          <p className="text-sm text-slate-500">
            Track business spending, upload receipts, edit categories, and manage approvals.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50">
            <UploadCloud className="h-4 w-4" /> Upload Receipt
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) handleReceiptUpload(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" /> Add Expense
          </button>
        </div>
      </div>

      {banner && <Banner type={banner.type} onDismiss={() => setBanner(null)}>{banner.text}</Banner>}

      {/* Summary KPI + Category Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          <StatCard
            title="Filtered Expense Total"
            value={formatINR(data.summary.total_amount)}
            subtitle={`${data.summary.count} expense records`}
            icon={Receipt}
            accent="amber"
          />
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-card">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Top Categories</h4>
            {data.summary.by_category.length === 0 ? (
              <p className="text-xs text-slate-400">No expense categories recorded.</p>
            ) : (
              <div className="space-y-2">
                {data.summary.by_category.slice(0, 5).map((c) => (
                  <div key={c.category} className="flex justify-between text-xs">
                    <span className="text-slate-700 font-medium">{c.category}</span>
                    <span className="font-semibold text-navy-900">{formatINR(c.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-card">
          <h3 className="text-sm font-semibold text-navy-900 mb-3">Category-Based Expense Report</h3>
          <div className="h-56">
            {data.summary.by_category.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Add expenses to visualize category breakdown.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.summary.by_category}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatINR(val)} />
                  <Bar dataKey="total" name="Spend" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-card">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense title, vendor, notes..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
        >
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
        >
          {['All', 'Pending', 'Approved', 'Rejected', 'Reimbursed'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* Expense Table */}
      {loading ? (
        <LoadingSpinner label="Loading expenses..." />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses recorded"
          description="Record an expense manually or upload a receipt to categorize and track business spend."
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Title & Vendor</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Total (incl. Tax)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDateIN(exp.expense_date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{exp.title}</p>
                      <p className="text-xs text-slate-500">{exp.vendor_name || 'No vendor'} • {exp.payment_method || 'Bank'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={exp.category}
                        onChange={(e) => handleCategoryChange(exp.id, e.target.value)}
                        className="px-2 py-1 border border-slate-200 rounded-md text-xs bg-white"
                      >
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {formatINR(exp.total_amount)}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={exp.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                      {exp.status === 'Pending' && (
                        <>
                          <button
                            onClick={() => handleStatusChange(exp.id, 'Approved')}
                            className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Approve expense"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleStatusChange(exp.id, 'Rejected')}
                            className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                            title="Reject expense"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => setDeleteTarget(exp)}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">Record Expense</h3>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSaveExpense} className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Expense Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Monthly Cloud Hosting" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor Name</label>
                <input value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Amount (₹) *</label>
                <input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax (₹)</label>
                <input type="number" step="0.01" value={form.tax_amount} onChange={(e) => setForm({ ...form, tax_amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                <input type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
                <input value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={autoCat} onChange={(e) => setAutoCat(e.target.checked)} />
                  Use AI to verify/auto-categorize if OpenAI API key is configured
                </label>
              </div>
              <div className="col-span-2 flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700">Save Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Expense"
        message={`Delete expense "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

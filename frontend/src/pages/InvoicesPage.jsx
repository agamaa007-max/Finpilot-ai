import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  History,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, ConfirmDialog, EmptyState, LoadingSpinner, StatusBadge } from '../components/UI';
import { formatDateIN, formatDateTimeIN, formatINR } from '../utils/format';

const STATUS_OPTIONS = ['All', 'Uploaded', 'Processing', 'Review Required', 'Approved', 'Rejected', 'Paid', 'Overdue'];

export default function InvoicesPage() {
  const { activeBusiness } = useAuth();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState(null);

  const [uploading, setUploading] = useState(false);
  const [uploadType, setUploadType] = useState('payable');
  const [dragActive, setDragActive] = useState(false);

  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [editForm, setEditForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    invoice_type: 'payable',
    vendor_name: '',
    vendor_gstin: '',
    buyer_name: '',
    buyer_gstin: '',
    invoice_number: '',
    invoice_date: new Date().toISOString().slice(0, 10),
    due_date: '',
    subtotal: '',
    cgst: '0',
    sgst: '0',
    igst: '0',
    grand_total: '',
    payment_terms: 'Net 30',
  });

  const loadInvoices = useCallback(() => {
    if (!activeBusiness) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (typeFilter !== 'all') params.set('invoice_type', typeFilter);
    if (search.trim()) params.set('search', search.trim());
    api
      .get(`/invoices?${params.toString()}`)
      .then(setInvoices)
      .catch((err) => setBanner({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id, statusFilter, typeFilter, search]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const openInspector = async (inv) => {
    setSelected(inv);
    setEditForm({
      ...inv,
      invoice_date: inv.invoice_date || '',
      due_date: inv.due_date || '',
      subtotal: inv.subtotal ?? '',
      cgst: inv.cgst ?? '',
      sgst: inv.sgst ?? '',
      igst: inv.igst ?? '',
      total_tax: inv.total_tax ?? '',
      grand_total: inv.grand_total ?? '',
    });
    try {
      const h = await api.get(`/invoices/${inv.id}/history`);
      setHistory(h);
    } catch {
      setHistory([]);
    }
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setBanner(null);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('invoice_type', uploadType);
    try {
      const res = await api.post('/invoices/upload', formData);
      setBanner({
        type: res.configuration_required ? 'warning' : 'success',
        text: res.ai_message,
      });
      loadInvoices();
      if (res.invoice) openInspector(res.invoice);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm) return;
    setSaving(true);
    const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
    try {
      const updated = await api.patch(`/invoices/${editForm.id}`, {
        invoice_type: editForm.invoice_type,
        vendor_name: editForm.vendor_name || null,
        vendor_gstin: editForm.vendor_gstin || null,
        buyer_name: editForm.buyer_name || null,
        buyer_gstin: editForm.buyer_gstin || null,
        invoice_number: editForm.invoice_number || null,
        invoice_date: editForm.invoice_date || null,
        due_date: editForm.due_date || null,
        subtotal: numOrNull(editForm.subtotal),
        cgst: numOrNull(editForm.cgst),
        sgst: numOrNull(editForm.sgst),
        igst: numOrNull(editForm.igst),
        total_tax: numOrNull(editForm.total_tax),
        grand_total: numOrNull(editForm.grand_total),
        payment_terms: editForm.payment_terms || null,
        status: editForm.status,
      });
      setBanner({ type: 'success', text: 'Invoice saved and audit history recorded.' });
      loadInvoices();
      openInspector(updated);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleManualCreate = async (e) => {
    e.preventDefault();
    try {
      const sub = Number(manualForm.subtotal || 0);
      const c = Number(manualForm.cgst || 0);
      const s = Number(manualForm.sgst || 0);
      const i = Number(manualForm.igst || 0);
      const tax = c + s + i;
      const grand = manualForm.grand_total ? Number(manualForm.grand_total) : sub + tax;
      await api.post('/invoices', {
        ...manualForm,
        due_date: manualForm.due_date || null,
        subtotal: sub,
        cgst: c,
        sgst: s,
        igst: i,
        total_tax: tax,
        grand_total: grand,
        status: 'Review Required',
      });
      setManualOpen(false);
      setBanner({ type: 'success', text: 'Invoice recorded.' });
      loadInvoices();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/invoices/${deleteTarget.id}`);
      setDeleteTarget(null);
      if (selected?.id === deleteTarget.id) setSelected(null);
      setBanner({ type: 'success', text: 'Invoice deleted.' });
      loadInvoices();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">AI Invoice Intelligence</h1>
          <p className="text-sm text-slate-500">
            Upload PDF, JPG, or PNG invoices for structured extraction, arithmetic validation, and duplicate detection.
          </p>
        </div>
        <button
          onClick={() => setManualOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
        >
          <Plus className="h-4 w-4" /> Manual Invoice Entry
        </button>
      </div>

      {banner && (
        <Banner type={banner.type} onDismiss={() => setBanner(null)}>
          {banner.text}
        </Banner>
      )}

      {/* Drag & Drop Upload Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleFileUpload(file);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 bg-white transition-colors ${
          dragActive ? 'border-brand-600 bg-blue-50/40' : 'border-slate-300'
        }`}
      >
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
              <UploadCloud className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-semibold text-navy-900">
                {uploading ? 'Uploading & extracting invoice fields...' : 'Drag & drop an invoice PDF, JPG, or PNG'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Original documents are preserved. Missing fields remain null and never fabricated.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
            >
              <option value="payable">Supplier Bill (Payable)</option>
              <option value="receivable">Customer Invoice (Receivable)</option>
            </select>
            <label className="cursor-pointer px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
              {uploading ? 'Processing...' : 'Select File'}
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                disabled={uploading}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-card">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, vendor, buyer, GSTIN..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
        >
          <option value="all">All Types</option>
          <option value="payable">Payables</option>
          <option value="receivable">Receivables</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* Invoices Table */}
      {loading ? (
        <LoadingSpinner label="Loading invoices..." />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No invoices found"
          description="Upload a PDF/image invoice above or create one manually to get started."
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Party & GSTIN</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Date / Due</th>
                  <th className="px-4 py-3 text-right">Tax</th>
                  <th className="px-4 py-3 text-right">Grand Total</th>
                  <th className="px-4 py-3">Checks</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-navy-900">
                      <button onClick={() => openInspector(inv)} className="hover:text-brand-600 hover:underline text-left">
                        {inv.invoice_number || inv.file_name || 'Unnumbered'}
                      </button>
                      {inv.confidence_score !== null && (
                        <p className="text-[11px] font-normal text-slate-500">
                          AI Confidence: {Math.round(inv.confidence_score * 100)}%
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {(inv.invoice_type === 'receivable' ? inv.buyer_name : inv.vendor_name) || '—'}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {(inv.invoice_type === 'receivable' ? inv.buyer_gstin : inv.vendor_gstin) || 'No GSTIN'}
                      </p>
                    </td>
                    <td className="px-4 py-3 capitalize text-xs font-medium text-slate-600">{inv.invoice_type}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      <div>Inv: {formatDateIN(inv.invoice_date)}</div>
                      <div>Due: {formatDateIN(inv.due_date)}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                      {inv.total_tax !== null ? formatINR(inv.total_tax) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {inv.grand_total !== null ? formatINR(inv.grand_total) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-col gap-1">
                        {inv.arithmetic_valid === true && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Math OK
                          </span>
                        )}
                        {inv.arithmetic_valid === false && (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <AlertTriangle className="h-3.5 w-3.5" /> Math Mismatch
                          </span>
                        )}
                        {inv.duplicate_warning && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <AlertTriangle className="h-3.5 w-3.5" /> Duplicate Alert
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openInspector(inv)}
                        className="text-xs font-semibold text-brand-600 hover:underline"
                      >
                        Review
                      </button>
                      <button
                        onClick={() => setDeleteTarget(inv)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        title="Delete invoice"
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

      {/* Review & Edit Modal/Drawer */}
      {selected && editForm && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto p-6 shadow-elevated border-l border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-navy-900">
                  Review Invoice: {selected.invoice_number || selected.file_name || 'Draft'}
                </h2>
                <p className="text-xs text-slate-500">
                  Verify extracted fields, arithmetic, and GST details before approving.
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {selected.file_name && (
              <div className="mt-4 flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
                <span className="font-medium text-slate-700 truncate">Original Document: {selected.file_name}</span>
                <button
                  onClick={() => api.download(`/invoices/${selected.id}/file`, selected.file_name)}
                  className="inline-flex items-center gap-1 text-brand-600 font-semibold hover:underline shrink-0"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
              </div>
            )}

            {selected.arithmetic_notes && (
              <div className="mt-3">
                <Banner type={selected.arithmetic_valid === false ? 'error' : 'info'}>
                  {selected.arithmetic_notes}
                </Banner>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {STATUS_OPTIONS.filter((s) => s !== 'All').map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Number</label>
                <input
                  value={editForm.invoice_number || ''}
                  onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor Name</label>
                <input
                  value={editForm.vendor_name || ''}
                  onChange={(e) => setEditForm({ ...editForm, vendor_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor GSTIN</label>
                <input
                  value={editForm.vendor_gstin || ''}
                  onChange={(e) => setEditForm({ ...editForm, vendor_gstin: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer Name</label>
                <input
                  value={editForm.buyer_name || ''}
                  onChange={(e) => setEditForm({ ...editForm, buyer_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer GSTIN</label>
                <input
                  value={editForm.buyer_gstin || ''}
                  onChange={(e) => setEditForm({ ...editForm, buyer_gstin: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Date</label>
                <input
                  type="date"
                  value={editForm.invoice_date || ''}
                  onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={editForm.due_date || ''}
                  onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Taxable Subtotal (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.subtotal}
                  onChange={(e) => setEditForm({ ...editForm, subtotal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">CGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.cgst}
                  onChange={(e) => setEditForm({ ...editForm, cgst: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.sgst}
                  onChange={(e) => setEditForm({ ...editForm, sgst: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">IGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.igst}
                  onChange={(e) => setEditForm({ ...editForm, igst: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Grand Total (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.grand_total}
                  onChange={(e) => setEditForm({ ...editForm, grand_total: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Terms</label>
                <input
                  value={editForm.payment_terms || ''}
                  onChange={(e) => setEditForm({ ...editForm, payment_terms: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
                >
                  {saving ? 'Saving...' : 'Save Corrections'}
                </button>
              </div>
            </form>

            {/* Line Items */}
            {selected.items?.length > 0 && (
              <div className="mt-6">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Line Items</h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Description</th>
                        <th className="px-3 py-2">HSN/SAC</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selected.items.map((it) => (
                        <tr key={it.id}>
                          <td className="px-3 py-2 font-medium text-slate-800">{it.description}</td>
                          <td className="px-3 py-2 font-mono">{it.hsn_sac || '—'}</td>
                          <td className="px-3 py-2 text-right">{it.quantity}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatINR(it.total_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Audit History */}
            <div className="mt-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" /> Modification Audit History
              </h4>
              {history.length === 0 ? (
                <p className="text-xs text-slate-500">No modification records yet.</p>
              ) : (
                <div className="space-y-2">
                  {history.map((h) => (
                    <div key={h.id} className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="flex justify-between font-semibold text-slate-800">
                        <span>{h.action}</span>
                        <span className="text-slate-500 font-normal">{formatDateTimeIN(h.created_at)}</span>
                      </div>
                      <pre className="mt-1 text-[11px] text-slate-600 overflow-x-auto">
                        {JSON.stringify(h.details, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual Create Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">Record Invoice Manually</h3>
              <button onClick={() => setManualOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleManualCreate} className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Type</label>
                <select
                  value={manualForm.invoice_type}
                  onChange={(e) => setManualForm({ ...manualForm, invoice_type: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="payable">Payable (Supplier Bill)</option>
                  <option value="receivable">Receivable (Customer Sales Invoice)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Number *</label>
                <input required value={manualForm.invoice_number} onChange={(e) => setManualForm({ ...manualForm, invoice_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor / Seller Name</label>
                <input required value={manualForm.vendor_name} onChange={(e) => setManualForm({ ...manualForm, vendor_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor GSTIN</label>
                <input value={manualForm.vendor_gstin} onChange={(e) => setManualForm({ ...manualForm, vendor_gstin: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer Name</label>
                <input value={manualForm.buyer_name} onChange={(e) => setManualForm({ ...manualForm, buyer_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Date *</label>
                <input type="date" required value={manualForm.invoice_date} onChange={(e) => setManualForm({ ...manualForm, invoice_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                <input type="date" value={manualForm.due_date} onChange={(e) => setManualForm({ ...manualForm, due_date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Taxable Subtotal (₹) *</label>
                <input type="number" step="0.01" required value={manualForm.subtotal} onChange={(e) => setManualForm({ ...manualForm, subtotal: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">CGST (₹)</label>
                <input type="number" step="0.01" value={manualForm.cgst} onChange={(e) => setManualForm({ ...manualForm, cgst: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SGST (₹)</label>
                <input type="number" step="0.01" value={manualForm.sgst} onChange={(e) => setManualForm({ ...manualForm, sgst: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">IGST (₹)</label>
                <input type="number" step="0.01" value={manualForm.igst} onChange={(e) => setManualForm({ ...manualForm, igst: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="col-span-2 flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setManualOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700">Save Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Invoice"
        message={`Are you sure you want to delete invoice ${deleteTarget?.invoice_number || deleteTarget?.file_name || ''}? This action is logged and cannot be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

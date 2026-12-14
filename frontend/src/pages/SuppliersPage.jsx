import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Search, Trash2, Truck, X } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, ConfirmDialog, EmptyState, LoadingSpinner, StatusBadge } from '../components/UI';
import { formatDateIN, formatINR } from '../utils/format';

const EMPTY_FORM = {
  supplier_name: '',
  company_name: '',
  email: '',
  phone: '',
  gstin: '',
  address: '',
  notes: '',
};

export default function SuppliersPage() {
  const { activeBusiness } = useAuth();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [detail, setDetail] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadSuppliers = useCallback(() => {
    if (!activeBusiness) return;
    setLoading(true);
    const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    api
      .get(`/suppliers${q}`)
      .then(setSuppliers)
      .catch((err) => setBanner({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id, search]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (sup) => {
    setEditingId(sup.id);
    setForm({
      supplier_name: sup.supplier_name || '',
      company_name: sup.company_name || '',
      email: sup.email || '',
      phone: sup.phone || '',
      gstin: sup.gstin || '',
      address: sup.address || '',
      notes: sup.notes || '',
    });
    setModalOpen(true);
  };

  const openDetails = async (sup) => {
    try {
      const res = await api.get(`/suppliers/${sup.id}`);
      setDetail(res);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      email: form.email || null,
      gstin: form.gstin || null,
    };
    try {
      if (editingId) {
        await api.patch(`/suppliers/${editingId}`, payload);
        setBanner({ type: 'success', text: 'Supplier updated.' });
      } else {
        await api.post('/suppliers', payload);
        setBanner({ type: 'success', text: 'Supplier added to directory.' });
      }
      setModalOpen(false);
      loadSuppliers();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/suppliers/${deleteTarget.id}`);
      setDeleteTarget(null);
      setBanner({ type: 'success', text: 'Supplier removed.' });
      loadSuppliers();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Supplier Directory</h1>
          <p className="text-sm text-slate-500">
            Manage vendor contacts, GSTINs, recorded purchases, and outstanding payables.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" /> Add Supplier
        </button>
      </div>

      {banner && <Banner type={banner.type} onDismiss={() => setBanner(null)}>{banner.text}</Banner>}

      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-card">
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier name, company, GSTIN..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading supplier directory..." />
      ) : suppliers.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No suppliers recorded yet"
          description="Add your vendors and distributors to track GSTINs, purchases, and outstanding payables."
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Company / Contact</th>
                  <th className="px-4 py-3">GSTIN</th>
                  <th className="px-4 py-3">Email & Phone</th>
                  <th className="px-4 py-3 text-right">Recorded Purchases</th>
                  <th className="px-4 py-3 text-right">Outstanding Payable</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">{s.company_name || s.supplier_name}</p>
                      <p className="text-xs text-slate-500">{s.supplier_name}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{s.gstin || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{s.email || '—'}</div>
                      <div>{s.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-800 whitespace-nowrap">
                      {formatINR(s.total_recorded_purchases)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-rose-700 whitespace-nowrap">
                      {formatINR(s.outstanding_payable)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                      <button onClick={() => openDetails(s)} className="p-1.5 text-slate-500 hover:text-brand-600" title="View details">
                        <Eye className="h-4 w-4 inline" />
                      </button>
                      <button onClick={() => openEdit(s)} className="p-1.5 text-slate-500 hover:text-brand-600" title="Edit">
                        <Pencil className="h-4 w-4 inline" />
                      </button>
                      <button onClick={() => setDeleteTarget(s)} className="p-1.5 text-slate-400 hover:text-rose-600" title="Delete">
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">{editingId ? 'Edit Supplier' : 'Add Supplier'}</h3>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Name *</label>
                <input required value={form.supplier_name} onChange={(e) => setForm({ ...form, supplier_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name</label>
                <input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN (Optional)</label>
                <input maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700">Save Supplier</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="bg-white w-full max-w-lg h-full overflow-y-auto p-6 shadow-elevated">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-navy-900">
                  {detail.supplier.company_name || detail.supplier.supplier_name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{detail.supplier.gstin || 'No GSTIN recorded'}</p>
              </div>
              <button onClick={() => setDetail(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl">
                <span className="text-slate-500">Total Purchases</span>
                <p className="text-base font-bold text-navy-900 mt-1">{formatINR(detail.supplier.total_recorded_purchases)}</p>
              </div>
              <div className="p-3 bg-rose-50 rounded-xl">
                <span className="text-rose-700">Outstanding Payable</span>
                <p className="text-base font-bold text-rose-800 mt-1">{formatINR(detail.supplier.outstanding_payable)}</p>
              </div>
            </div>
            <h4 className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-500">Transaction History (Invoices)</h4>
            {detail.invoices.length === 0 ? (
              <p className="text-xs text-slate-500 mt-2">No linked invoices found.</p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {detail.invoices.map((i) => (
                  <div key={i.id} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-800">{i.invoice_number || 'Draft'}</p>
                      <p className="text-slate-500">{formatDateIN(i.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{formatINR(i.grand_total)}</p>
                      <StatusBadge status={i.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Supplier"
        message={`Remove ${deleteTarget?.company_name || deleteTarget?.supplier_name}? Existing invoices will remain in your records.`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

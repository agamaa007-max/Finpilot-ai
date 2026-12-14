import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { Banner } from '../components/UI';

export default function OnboardingPage() {
  const { addCreatedBusiness, businesses } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    business_email: '',
    phone: '',
    gstin: '',
    business_type: 'Private Limited',
    industry: 'Manufacturing',
    address: '',
    financial_year: '2026-27',
    default_currency: 'INR',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        business_email: form.business_email || null,
        gstin: form.gstin || null,
      };
      const created = await api.post('/businesses', payload, { skipBusinessHeader: true });
      addCreatedBusiness(created);
      navigate('/app/overview');
    } catch (err) {
      setError(err.message || 'Failed to create business workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-elevated p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-navy-900">Set Up Your Business Workspace</h1>
            <p className="text-sm text-slate-500">
              Each business gets its own strictly isolated database workspace.
            </p>
          </div>
        </div>

        {error && <div className="mt-5"><Banner type="error">{error}</Banner></div>}

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Zenith Auto Components Pvt Ltd"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Business Email</label>
            <input
              type="email"
              value={form.business_email}
              onChange={(e) => setForm({ ...form, business_email: e.target.value })}
              placeholder="accounts@company.in"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 22 4000 1000"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN (Optional)</label>
            <input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              placeholder="27AABCA1234E1ZB"
              maxLength={15}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Business Type</label>
            <select
              value={form.business_type}
              onChange={(e) => setForm({ ...form, business_type: e.target.value })}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option>Private Limited</option>
              <option>LLP</option>
              <option>Partnership</option>
              <option>Proprietorship</option>
              <option>CA / Accounting Firm</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Industry</label>
            <select
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option>Manufacturing</option>
              <option>Wholesale Distribution</option>
              <option>Trading</option>
              <option>Accounting & CA Services</option>
              <option>Logistics & Supply Chain</option>
              <option>Retail / E-Commerce</option>
              <option>IT / SaaS</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Financial Year</label>
            <select
              value={form.financial_year}
              onChange={(e) => setForm({ ...form, financial_year: e.target.value })}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="2026-27">FY 2026-27 (Apr - Mar)</option>
              <option value="2025-26">FY 2025-26 (Apr - Mar)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Currency</label>
            <select
              value={form.default_currency}
              onChange={(e) => setForm({ ...form, default_currency: e.target.value })}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="INR">INR (₹)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Business Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Registered office or industrial unit address"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-2">
            {businesses.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('/app/overview')}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 flex items-center gap-2"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Business Workspace
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

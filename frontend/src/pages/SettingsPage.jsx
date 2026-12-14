import React, { useEffect, useState } from 'react';
import { Bell, Building2, KeyRound, Shield, Trash2, User, Users } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, LoadingSpinner } from '../components/UI';
import { formatDateTimeIN } from '../utils/format';

const ROLES = ['Owner', 'Admin', 'Finance Manager', 'Accountant', 'Viewer'];

export default function SettingsPage() {
  const { user, activeBusiness, refreshSession } = useAuth();
  const [tab, setTab] = useState('company');
  const [banner, setBanner] = useState(null);
  const [loading, setLoading] = useState(true);

  const [profileForm, setProfileForm] = useState({ full_name: '', phone: '' });
  const [bizForm, setBizForm] = useState({});
  const [team, setTeam] = useState([]);
  const [newMember, setNewMember] = useState({ email: '', full_name: '', role: 'Accountant' });
  const [prefs, setPrefs] = useState({});
  const [integrations, setIntegrations] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);

  useEffect(() => {
    if (!activeBusiness) return;
    setLoading(true);
    setProfileForm({ full_name: user?.full_name || '', phone: user?.phone || '' });
    setBizForm({
      name: activeBusiness.name || '',
      business_email: activeBusiness.business_email || '',
      phone: activeBusiness.phone || '',
      gstin: activeBusiness.gstin || '',
      business_type: activeBusiness.business_type || '',
      industry: activeBusiness.industry || '',
      address: activeBusiness.address || '',
      financial_year: activeBusiness.financial_year || '2026-27',
    });

    Promise.all([
      api.get('/businesses/team'),
      api.get('/businesses/settings'),
      api.get('/businesses/integrations-status'),
      api.get('/businesses/audit-logs'),
    ])
      .then(([t, s, integ, logs]) => {
        setTeam(t);
        setPrefs(s);
        setIntegrations(integ);
        setAuditLogs(logs);
      })
      .catch((err) => setBanner({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id]);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.patch('/auth/me', profileForm, { skipBusinessHeader: true });
      await refreshSession();
      setBanner({ type: 'success', text: 'User profile updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const saveBusiness = async (e) => {
    e.preventDefault();
    try {
      await api.patch('/businesses/current', {
        ...bizForm,
        business_email: bizForm.business_email || null,
        gstin: bizForm.gstin || null,
      });
      await refreshSession();
      setBanner({ type: 'success', text: 'Company details saved.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const addMember = async (e) => {
    e.preventDefault();
    try {
      const created = await api.post('/businesses/team', newMember);
      setNewMember({ email: '', full_name: '', role: 'Accountant' });
      const updated = await api.get('/businesses/team');
      setTeam(updated);
      if (created.dev_invite_token) {
        setBanner({
          type: 'success',
          text: `Team member added. Development password-setup link: /reset-password?token=${created.dev_invite_token}`,
        });
      } else {
        setBanner({ type: 'success', text: 'Team member added.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const changeRole = async (id, role) => {
    try {
      await api.patch(`/businesses/team/${id}`, { role });
      setTeam(await api.get('/businesses/team'));
      setBanner({ type: 'success', text: 'Role updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const removeMember = async (id) => {
    try {
      await api.delete(`/businesses/team/${id}`);
      setTeam(await api.get('/businesses/team'));
      setBanner({ type: 'success', text: 'Team member removed.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const togglePref = async (key) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await api.patch('/businesses/settings', { [key]: next[key] });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  if (loading) return <LoadingSpinner label="Loading workspace settings..." />;

  const tabs = [
    { id: 'company', label: 'Company & GSTIN', icon: Building2 },
    { id: 'profile', label: 'User Profile', icon: User },
    { id: 'team', label: 'Team & RBAC', icon: Users },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Security & Audit', icon: Shield },
    { id: 'integrations', label: 'API & Integrations', icon: KeyRound },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Workspace Settings</h1>
        <p className="text-sm text-slate-500">
          Configure company details, role-based access control, security preferences, and API status.
        </p>
      </div>

      {banner && <Banner type={banner.type} onDismiss={() => setBanner(null)}>{banner.text}</Banner>}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold ${
                tab === t.id ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'company' && (
        <form onSubmit={saveBusiness} className="bg-white rounded-xl border border-slate-200 p-6 shadow-card grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-3xl">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name</label>
            <input required value={bizForm.name || ''} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Business Email</label>
            <input type="email" value={bizForm.business_email || ''} onChange={(e) => setBizForm({ ...bizForm, business_email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
            <input value={bizForm.phone || ''} onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN</label>
            <input maxLength={15} value={bizForm.gstin || ''} onChange={(e) => setBizForm({ ...bizForm, gstin: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Financial Year</label>
            <input value={bizForm.financial_year || ''} onChange={(e) => setBizForm({ ...bizForm, financial_year: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
            <textarea rows={2} value={bizForm.address || ''} onChange={(e) => setBizForm({ ...bizForm, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
              Save Company Details
            </button>
          </div>
        </form>
      )}

      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="bg-white rounded-xl border border-slate-200 p-6 shadow-card space-y-4 max-w-lg">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email (Read-Only)</label>
            <input disabled value={user?.email || ''} className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg text-sm text-slate-500" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input required value={profileForm.full_name} onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
            <input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            Update Profile
          </button>
        </form>
      )}

      {tab === 'team' && (
        <div className="space-y-6 max-w-4xl">
          <form onSubmit={addMember} className="bg-white rounded-xl border border-slate-200 p-5 shadow-card grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input required value={newMember.full_name} onChange={(e) => setNewMember({ ...newMember, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input type="email" required value={newMember.email} onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
              <select value={newMember.role} onChange={(e) => setNewMember({ ...newMember, role: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                {ROLES.filter((r) => r !== 'Owner').map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
              Add Member
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Role (Enforced on Backend)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{m.full_name}</p>
                      <p className="text-xs text-slate-500">{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={m.role}
                        disabled={m.role === 'Owner'}
                        onChange={(e) => changeRole(m.id, e.target.value)}
                        className="px-2.5 py-1 border border-slate-300 rounded-md text-xs bg-white disabled:bg-slate-100"
                      >
                        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {m.role !== 'Owner' && (
                        <button onClick={() => removeMember(m.id)} className="p-1.5 text-slate-400 hover:text-rose-600">
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-card max-w-xl space-y-4">
          {[
            ['email_alerts', 'Email Alerts', 'Receive email notifications for critical financial flags.'],
            ['overdue_reminders', 'Overdue Invoice Reminders', 'Alert when receivable or payable due dates pass.'],
            ['gst_mismatch_alerts', 'GST Discrepancy Alerts', 'Highlight missing GSTINs or tax arithmetic mismatches.'],
            ['weekly_digest', 'Weekly Summary Digest', 'Receive a weekly cash flow and expense summary.'],
          ].map(([key, title, desc]) => (
            <label key={key} className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-navy-900">{title}</p>
                <p className="text-xs text-slate-500">{desc}</p>
              </div>
              <input type="checkbox" checked={!!prefs[key]} onChange={() => togglePref(key)} className="mt-1 h-4 w-4 accent-brand-600" />
            </label>
          ))}
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-6 max-w-4xl">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-navy-900">Require Two-Step Approval Policy</p>
                <p className="text-xs text-slate-500">Enforce manager sign-off on high-value expenses and match confirmations.</p>
              </div>
              <input
                type="checkbox"
                checked={!!prefs.require_two_step_approval}
                onChange={() => togglePref('require_two_step_approval')}
                className="h-4 w-4 accent-brand-600"
              />
            </label>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-navy-900">Workspace Audit Trail (Latest 50 Events)</h3>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-semibold text-navy-900">{l.action}</span>{' '}
                    <span className="text-slate-500">({l.entity_type})</span>
                  </div>
                  <span className="text-slate-400 whitespace-nowrap">{formatDateTimeIN(l.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'integrations' && integrations && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-card max-w-2xl space-y-4 text-sm">
          <h3 className="font-bold text-navy-900">Backend Integration Status</h3>
          <p className="text-xs text-slate-500">
            API keys are stored exclusively on the backend in <code className="bg-slate-100 px-1 rounded">backend/.env</code> and never exposed to the browser.
          </p>
          <div className="divide-y divide-slate-100">
            {[
              ['Database Engine', integrations.database_engine, true],
              ['Supabase Auth', integrations.supabase_auth_configured ? 'Connected' : 'Local Dev Auth Mode (Configure SUPABASE_URL & SUPABASE_ANON_KEY)', integrations.supabase_auth_configured],
              ['Supabase Storage', integrations.supabase_storage_configured ? 'Connected' : 'Local Uploads Folder (Configure SUPABASE_SERVICE_ROLE_KEY)', integrations.supabase_storage_configured],
              ['OpenAI API', integrations.openai_configured ? `Configured (${integrations.openai_model})` : 'Not Configured (Add OPENAI_API_KEY in backend/.env)', integrations.openai_configured],
              ['Live GSTN Verification API', 'Not Integrated (Format & Checksum Checks Active)', false],
            ].map(([name, statusText, ok]) => (
              <div key={name} className="py-3 flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800">{name}</span>
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                  {statusText}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

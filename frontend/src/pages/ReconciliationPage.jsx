import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Check, Download, RefreshCw, UploadCloud, X } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, EmptyState, LoadingSpinner, StatCard, StatusBadge } from '../components/UI';
import { formatDateIN, formatINR } from '../utils/format';

export default function ReconciliationPage() {
  const { activeBusiness } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [filterTab, setFilterTab] = useState('all');
  const [manualTx, setManualTx] = useState(null);
  const [manualInvoiceId, setManualInvoiceId] = useState('');

  const loadWorkspace = useCallback(() => {
    if (!activeBusiness) return;
    setLoading(true);
    api
      .get('/reconciliation')
      .then(setData)
      .catch((err) => setBanner({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleCsvUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setBanner(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/reconciliation/upload-csv', fd);
      setBanner({
        type: 'success',
        text: `Imported ${res.imported_count} transactions (${res.duplicate_count} duplicate rows flagged, ${res.suggestions_created} new match suggestions).`,
      });
      loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleReviewMatch = async (matchId, decision) => {
    try {
      await api.post(`/reconciliation/matches/${matchId}/review`, { decision });
      setBanner({
        type: decision === 'Approved' ? 'success' : 'info',
        text: `Match ${decision.toLowerCase()} and recorded in audit log.`,
      });
      loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleManualMatch = async (e) => {
    e.preventDefault();
    if (!manualTx || !manualInvoiceId) return;
    try {
      await api.post('/reconciliation/manual-match', {
        bank_transaction_id: manualTx.id,
        invoice_id: manualInvoiceId,
      });
      setManualTx(null);
      setManualInvoiceId('');
      setBanner({ type: 'success', text: 'Manual match confirmed.' });
      loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const downloadSampleCsv = () => {
    const sample = [
      'Date,Description,Reference,Debit,Credit',
      '10/12/2026,NEFT DR BHARAT STEEL BSAL-8841,UTR991122,218300,0',
      '11/12/2026,NEFT CR MAHINDRA INDUSTRIAL SALE-2026-103,UTR882233,0,601800',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_bank_statement.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingSpinner label="Loading bank reconciliation workspace..." />;
  if (!data) return null;

  const { counts, transactions, matches, unpaid_invoices } = data;
  const pendingMatches = matches.filter((m) => m.status === 'Suggested');
  const filteredTxs = transactions.filter((t) => {
    if (filterTab === 'all') return true;
    if (filterTab === 'matched') return t.reconciliation_status === 'Matched';
    if (filterTab === 'unmatched') return t.reconciliation_status === 'Unmatched';
    if (filterTab === 'possible') return t.reconciliation_status === 'Possible Match';
    if (filterTab === 'mismatch') return t.reconciliation_status === 'Amount Mismatch';
    if (filterTab === 'duplicate') return t.reconciliation_status === 'Duplicate' || t.is_duplicate;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Payment Reconciliation</h1>
          <p className="text-sm text-slate-500">
            Upload bank CSV statements, review suggested invoice matches, and keep a full audit trail. Uncertain matches are never auto-confirmed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={downloadSampleCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> Sample CSV
          </button>
          <button
            onClick={() => api.post('/reconciliation/run-matching', {}).then(() => loadWorkspace())}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" /> Re-Run Matcher
          </button>
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            <UploadCloud className="h-4 w-4" /> {uploading ? 'Importing...' : 'Upload Bank CSV'}
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) handleCsvUpload(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {banner && <Banner type={banner.type} onDismiss={() => setBanner(null)}>{banner.text}</Banner>}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <StatCard title="Matched" value={String(counts.matched)} accent="emerald" />
        <StatCard title="Possible Matches" value={String(counts.possible_matches)} accent="amber" />
        <StatCard title="Amount Mismatches" value={String(counts.amount_mismatches)} accent="rose" />
        <StatCard title="Unmatched" value={String(counts.unmatched)} accent="slate" />
        <StatCard title="Duplicates Flagged" value={String(counts.duplicates)} accent="amber" />
      </div>

      {/* Suggested Matches Queue */}
      {pendingMatches.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 shadow-card overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-amber-950">
              Suggested Matches Awaiting Human Approval ({pendingMatches.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingMatches.map((m) => (
              <div key={m.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={m.match_type} />
                    <span className="text-xs font-semibold text-slate-600">
                      Confidence: {Math.round(m.confidence_score * 100)}%
                    </span>
                    {m.amount_difference > 0 && (
                      <span className="text-xs text-rose-600 font-semibold">
                        Diff: {formatINR(m.amount_difference)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-navy-900">
                    Bank: {m.bank_transaction?.description} ({formatDateIN(m.bank_transaction?.date)}) —{' '}
                    <strong>
                      {formatINR(m.bank_transaction?.credit > 0 ? m.bank_transaction?.credit : m.bank_transaction?.debit)}
                    </strong>
                  </p>
                  <p className="text-xs text-slate-600">
                    Suggested Invoice: <strong>{m.invoice?.invoice_number}</strong> ({m.invoice?.party}) —{' '}
                    {formatINR(m.invoice?.grand_total)} • <em>{m.match_reason}</em>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleReviewMatch(m.id, 'Approved')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve Match
                  </button>
                  <button
                    onClick={() => handleReviewMatch(m.id, 'Rejected')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bank Transactions Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap gap-2">
          {[
            ['all', `All (${counts.total})`],
            ['matched', `Matched (${counts.matched})`],
            ['possible', `Possible (${counts.possible_matches})`],
            ['mismatch', `Mismatches (${counts.amount_mismatches})`],
            ['unmatched', `Unmatched (${counts.unmatched})`],
            ['duplicate', `Duplicates (${counts.duplicates})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilterTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterTab === key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredTxs.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={ArrowLeftRight}
              title="No bank transactions in this view"
              description="Upload a CSV bank statement with Date, Description, Debit, Credit, and Reference columns."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Description & Reference</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-4 py-3 text-right">Credit</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTxs.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDateIN(t.transaction_date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{t.description}</p>
                      <p className="text-xs text-slate-500 font-mono">Ref: {t.reference || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-rose-700 font-medium whitespace-nowrap">
                      {t.debit > 0 ? formatINR(t.debit) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-medium whitespace-nowrap">
                      {t.credit > 0 ? formatINR(t.credit) : '—'}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={t.reconciliation_status} /></td>
                    <td className="px-4 py-3 text-right">
                      {t.reconciliation_status !== 'Matched' && !t.is_duplicate && (
                        <button
                          onClick={() => setManualTx(t)}
                          className="text-xs font-semibold text-brand-600 hover:underline"
                        >
                          Match Manually
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Match Modal */}
      {manualTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated">
            <h3 className="text-lg font-bold text-navy-900">Match Bank Transaction to Invoice</h3>
            <p className="mt-1 text-xs text-slate-600">
              {manualTx.description} — {formatINR(manualTx.credit > 0 ? manualTx.credit : manualTx.debit)}
            </p>
            <form onSubmit={handleManualMatch} className="mt-4 space-y-4">
              <select
                required
                value={manualInvoiceId}
                onChange={(e) => setManualInvoiceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="">Select an open invoice...</option>
                {unpaid_invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.party} ({formatINR(inv.grand_total)})
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setManualTx(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold">
                  Confirm Match
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

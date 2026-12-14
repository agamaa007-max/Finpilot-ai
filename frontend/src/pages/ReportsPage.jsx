import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, LoadingSpinner } from '../components/UI';
import { formatINR } from '../utils/format';

const REPORT_TYPES = [
  { id: 'profit_and_loss', label: 'Profit & Loss Summary' },
  { id: 'expenses', label: 'Expense Report' },
  { id: 'invoices', label: 'Invoice Report' },
  { id: 'receivables', label: 'Outstanding Receivables' },
  { id: 'payables', label: 'Outstanding Payables' },
  { id: 'supplier_spending', label: 'Supplier Spending Report' },
  { id: 'gst_summary', label: 'GST Summary' },
  { id: 'reconciliation', label: 'Reconciliation Report' },
];

export default function ReportsPage() {
  const { activeBusiness } = useAuth();
  const [reportType, setReportType] = useState('profit_and_loss');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildQuery = () => {
    const p = new URLSearchParams();
    if (startDate) p.set('start_date', startDate);
    if (endDate) p.set('end_date', endDate);
    return p.toString();
  };

  useEffect(() => {
    if (!activeBusiness) return;
    setLoading(true);
    setError('');
    const q = buildQuery();
    api
      .get(`/reports/${reportType}${q ? `?${q}` : ''}`)
      .then(setReport)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id, reportType, startDate, endDate]);

  const handleExportCsv = () => {
    const q = buildQuery();
    api.download(`/reports/${reportType}?format=csv${q ? `&${q}` : ''}`, `finpilot_${reportType}.csv`);
  };

  const renderCell = (key, val) => {
    if (val === null || val === undefined) return '—';
    if (typeof val === 'boolean') return val ? 'Yes' : 'No';
    if (Array.isArray(val)) return val.length ? val.join('; ') : 'None';
    if (key.endsWith('_inr') || key === 'cgst' || key === 'sgst' || key === 'igst' || key === 'total_tax') {
      return formatINR(val);
    }
    return String(val);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Management Reports</h1>
          <p className="text-sm text-slate-500">
            Filter by period and export management summaries to CSV or printable PDF.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            <Printer className="h-4 w-4" /> Print / Export PDF
          </button>
        </div>
      </div>

      {/* Report Selector & Date Range */}
      <div className="no-print bg-white rounded-xl border border-slate-200 p-4 shadow-card flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Report Type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>{rt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">From Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">To Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
        </div>
        {(startDate || endDate) && (
          <button
            onClick={() => { setStartDate(''); setEndDate(''); }}
            className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            Clear Dates
          </button>
        )}
      </div>

      {error && <Banner type="error">{error}</Banner>}

      {loading ? (
        <LoadingSpinner label="Compiling management report..." />
      ) : report ? (
        <div className="space-y-4">
          <Banner type="warning" title="Management Summary Notice">
            {report.disclaimer}
          </Banner>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Object.entries(report.summary || {}).map(([k, v]) => (
              <div key={k} className="bg-white rounded-xl border border-slate-200 p-4 shadow-card">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {k.replace(/_/g, ' ')}
                </p>
                <p className="mt-1.5 text-xl font-bold text-navy-900">
                  {k.includes('inr') || k.includes('revenue') || k.includes('surplus') || k.includes('bills') || k.includes('expenses') || k.includes('position')
                    ? formatINR(v)
                    : String(v)}
                </p>
              </div>
            ))}
          </div>

          {/* Data Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-brand-600" />
              <h3 className="text-sm font-semibold text-navy-900">
                {REPORT_TYPES.find((r) => r.id === reportType)?.label} — {report.business_name}
              </h3>
            </div>
            {report.rows.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No records match the selected period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {Object.keys(report.rows[0]).map((col) => (
                        <th key={col} className="px-4 py-3 whitespace-nowrap">
                          {col.replace(/_/g, ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        {Object.entries(row).map(([k, val]) => (
                          <td key={k} className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {renderCell(k, val)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, LoadingSpinner, StatCard } from '../components/UI';
import { formatINR } from '../utils/format';

export default function GstIntelligencePage() {
  const { activeBusiness } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeBusiness) return;
    setLoading(true);
    api
      .get('/gst/analysis')
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id]);

  if (loading) return <LoadingSpinner label="Running GST format & consistency checks..." />;
  if (error) return <Banner type="error">{error}</Banner>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">GST Intelligence</h1>
        <p className="text-sm text-slate-500">
          GSTIN structure & checksum validation, arithmetic tax checks, CGST/SGST/IGST split review, and recorded ITC/output summaries.
        </p>
      </div>

      {/* Explicit GST Scope & Compliance Disclaimers */}
      <Banner type="info" title="Compliance Scope & Verification Notice">
        <ul className="list-disc pl-4 space-y-1 mt-1">
          <li>{data.disclaimers.format_vs_official}</li>
          <li>{data.disclaimers.arithmetic_vs_compliance}</li>
          <li>{data.disclaimers.professional_advice}</li>
        </ul>
      </Banner>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Input Tax Recorded (Payables)"
          value={formatINR(data.input_tax_recorded.total)}
          subtitle={`CGST ${formatINR(data.input_tax_recorded.cgst)} • SGST ${formatINR(data.input_tax_recorded.sgst)} • IGST ${formatINR(data.input_tax_recorded.igst)}`}
          icon={ShieldCheck}
          accent="blue"
        />
        <StatCard
          title="Output Tax Recorded (Sales)"
          value={formatINR(data.output_tax_recorded.total)}
          subtitle={`CGST ${formatINR(data.output_tax_recorded.cgst)} • SGST ${formatINR(data.output_tax_recorded.sgst)} • IGST ${formatINR(data.output_tax_recorded.igst)}`}
          icon={ShieldCheck}
          accent="emerald"
        />
        <StatCard
          title="Net GST Position (Recorded)"
          value={formatINR(data.net_gst_position)}
          subtitle="Output tax minus recorded input tax"
          accent="slate"
        />
        <StatCard
          title="Flagged Review Items"
          value={String(data.issues_count)}
          subtitle={data.business_gstin_format_valid ? `Company GSTIN Format Valid (${data.business_gstin_state})` : 'Company GSTIN missing or invalid format'}
          icon={ShieldAlert}
          accent={data.issues_count > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Issues List */}
      {data.issues.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-200 shadow-card overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200">
            <h3 className="text-sm font-semibold text-amber-950">
              Potential GST Review Items ({data.issues.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {data.issues.map((iss, idx) => (
              <div key={idx} className="px-5 py-3.5 flex items-start gap-3 text-sm">
                <AlertTriangle className={`h-4 w-4 mt-0.5 shrink-0 ${iss.severity === 'error' ? 'text-rose-600' : 'text-amber-600'}`} />
                <div>
                  <p className="font-semibold text-navy-900">
                    {iss.invoice_number} — {iss.party || 'Unknown Party'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{iss.issue}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invoice-level GST table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-navy-900">Per-Invoice GST Check Matrix</h3>
        </div>
        {data.invoice_checks.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">No invoices available for GST analysis yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Party</th>
                  <th className="px-4 py-3">GSTIN & Format Check</th>
                  <th className="px-4 py-3 text-right">CGST</th>
                  <th className="px-4 py-3 text-right">SGST</th>
                  <th className="px-4 py-3 text-right">IGST</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.invoice_checks.map((row) => (
                  <tr key={row.invoice_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-navy-900">{row.invoice_number}</td>
                    <td className="px-4 py-3 text-slate-700">{row.party || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs block">{row.gstin || 'Missing'}</span>
                      {row.gstin && (
                        <span className={`text-[11px] ${row.gstin_format_valid ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {row.gstin_format_valid ? `Format OK (${row.gstin_state})` : 'Invalid Format/Checksum'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(row.cgst)}</td>
                    <td className="px-4 py-3 text-right">{formatINR(row.sgst)}</td>
                    <td className="px-4 py-3 text-right">{formatINR(row.igst)}</td>
                    <td className="px-4 py-3 text-xs">
                      {row.flags.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> No Format/Math Flags
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">{row.flags.length} Flag(s)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Calendar, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner, LoadingSpinner, StatCard } from '../components/UI';
import { formatINR, formatINRCompact } from '../utils/format';

export default function CashFlowPage() {
  const { activeBusiness } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeBusiness) return;
    setLoading(true);
    api
      .get('/cash-flow')
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [activeBusiness?.id]);

  if (loading) return <LoadingSpinner label="Analyzing recorded cash flows..." />;
  if (error) return <Banner type="error">{error}</Banner>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Cash Flow Intelligence</h1>
        <p className="text-sm text-slate-500">
          Monitor recorded inflows/outflows, open receivables & payables, and historical-average estimate projections.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Recorded Income (Paid)" value={formatINR(data.recorded_income)} icon={ArrowUpRight} accent="emerald" />
        <StatCard title="Recorded Expenses & Paid Bills" value={formatINR(data.recorded_expenses)} icon={ArrowDownRight} accent="rose" />
        <StatCard title="Outstanding Customer Payments" value={formatINR(data.outstanding_customer_payments)} icon={TrendingUp} accent="blue" />
        <StatCard title="Upcoming Supplier Payments" value={formatINR(data.upcoming_supplier_payments)} icon={Calendar} accent="amber" />
      </div>

      {/* Monthly Cash Flow Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
        <h3 className="text-sm font-semibold text-navy-900">Monthly Cash Flow (Recorded)</h3>
        <p className="text-xs text-slate-500 mb-4">Paid inflows vs recorded outflows by month</p>
        <div className="h-72">
          {data.monthly_cash_flow.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              No monthly cash flow history recorded yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthly_cash_flow}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatINR(val)} />
                <Legend />
                <Bar dataKey="inflow" name="Cash Inflow" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="outflow" name="Cash Outflow" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 30-day & 90-day Projections */}
      {!data.forecast_available ? (
        <Banner type="warning" title="Cash Flow Projections Unavailable">
          {data.forecast_reason}
        </Banner>
      ) : (
        <div className="space-y-3">
          <Banner type="info" title={data.projections.label}>
            {data.forecast_reason} Projections below are non-guaranteed estimates for planning only.
          </Banner>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { title: '30-Day Estimate', block: data.projections.days_30 },
              { title: '90-Day Estimate', block: data.projections.days_90 },
            ].map((item) => (
              <div key={item.title} className="bg-white rounded-xl border border-slate-200 p-5 shadow-card">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-navy-900">{item.title}</h4>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-brand-700 border border-blue-200">
                    ESTIMATE
                  </span>
                </div>
                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Estimated Inflow</span>
                    <span className="font-semibold text-emerald-700">{formatINR(item.block.estimated_inflow)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Estimated Outflow</span>
                    <span className="font-semibold text-rose-700">{formatINR(item.block.estimated_outflow)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex justify-between font-bold text-navy-900">
                    <span>Estimated Net Position</span>
                    <span>{formatINR(item.block.estimated_net)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

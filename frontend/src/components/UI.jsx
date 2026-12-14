import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-brand-600 mb-3" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function StatCard({ title, value, subtitle, icon: Icon, trend, accent = 'blue' }) {
  const accentMap = {
    blue: 'bg-blue-50 text-brand-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    slate: 'bg-slate-100 text-slate-700',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-card hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 truncate">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
          {trend && <p className="mt-1.5 text-xs font-medium text-slate-600">{trend}</p>}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-lg shrink-0 ${accentMap[accent] || accentMap.blue}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusBadge({ status }) {
  const styles = {
    Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Approved: 'bg-blue-50 text-blue-700 border-blue-200',
    Matched: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Exact: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Suggested: 'bg-amber-50 text-amber-700 border-amber-200',
    'Review Required': 'bg-amber-50 text-amber-700 border-amber-200',
    'Possible Match': 'bg-amber-50 text-amber-700 border-amber-200',
    Possible: 'bg-amber-50 text-amber-700 border-amber-200',
    Pending: 'bg-amber-50 text-amber-700 border-amber-200',
    Uploaded: 'bg-slate-100 text-slate-700 border-slate-200',
    Processing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Unmatched: 'bg-slate-100 text-slate-700 border-slate-200',
    Overdue: 'bg-rose-50 text-rose-700 border-rose-200',
    Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
    'Amount Mismatch': 'bg-orange-50 text-orange-700 border-orange-200',
    Duplicate: 'bg-purple-50 text-purple-700 border-purple-200',
    Reimbursed: 'bg-teal-50 text-teal-700 border-teal-200',
  };
  const cls = styles[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {status}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center">
      {Icon && (
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 mb-4">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Banner({ type = 'info', title, children, onDismiss }) {
  const map = {
    info: { wrap: 'bg-blue-50 border-blue-200 text-blue-900', icon: Info },
    warning: { wrap: 'bg-amber-50 border-amber-200 text-amber-900', icon: AlertTriangle },
    error: { wrap: 'bg-rose-50 border-rose-200 text-rose-900', icon: AlertCircle },
    success: { wrap: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: CheckCircle2 },
  };
  const cfg = map[type] || map.info;
  const Icon = cfg.icon;
  return (
    <div className={`rounded-xl border px-4 py-3 flex items-start gap-3 text-sm ${cfg.wrap}`}>
      <Icon className="h-5 w-5 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-xs sm:text-sm opacity-90">{children}</div>
      </div>
      {onDismiss && (
        <button onClick={onDismiss} className="p-1 rounded hover:bg-black/5">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-slate-200">
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium rounded-lg text-white ${
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-brand-600 hover:bg-brand-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

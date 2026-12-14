import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { formatINR } from '../utils/format';

const NAV_ITEMS = [
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/invoices', label: 'Invoices', icon: FileText },
  { to: '/app/expenses', label: 'Expenses', icon: Receipt },
  { to: '/app/reconciliation', label: 'Reconciliation', icon: ArrowLeftRight },
  { to: '/app/gst', label: 'GST Intelligence', icon: ShieldCheck },
  { to: '/app/cash-flow', label: 'Cash Flow', icon: TrendingUp },
  { to: '/app/reports', label: 'Reports', icon: FileSpreadsheet },
  { to: '/app/assistant', label: 'AI Finance Assistant', icon: Bot },
  { to: '/app/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export default function AppLayout() {
  const { user, businesses, activeBusiness, switchBusiness, logout } = useAuth();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bizMenuOpen, setBizMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);

  useEffect(() => {
    if (!activeBusiness) return;
    api.get('/businesses/notifications').then(setNotifications).catch(() => {});
  }, [activeBusiness?.id]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      api.get(`/businesses/search?q=${encodeURIComponent(q)}`).then(setSearchResults).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleMarkRead = async (id) => {
    await api.patch(`/businesses/notifications/${id}/read`, {});
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const handleMarkAllRead = async () => {
    await api.post('/businesses/notifications/read-all', {});
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen bg-navy-900 text-slate-200 flex flex-col transition-all duration-200 border-r border-slate-800 ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
          <Link to="/app/overview" className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-9 w-9 rounded-lg bg-brand-600 flex items-center justify-center shrink-0 text-white font-bold shadow-sm">
              <BarChart3 className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="leading-tight">
                <span className="font-bold text-white tracking-tight block">FinPilot AI</span>
                <span className="text-[10px] uppercase tracking-wider text-blue-300 font-medium">
                  Finance Ops
                </span>
              </div>
            )}
          </Link>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`
                }
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {!collapsed && activeBusiness && (
          <div className="p-3 m-3 rounded-xl bg-slate-800/70 border border-slate-700/70 text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span>FY {activeBusiness.financial_year}</span>
              <span className="font-semibold text-blue-300">{activeBusiness.default_currency}</span>
            </div>
            <p className="mt-1 font-medium text-white truncate">{activeBusiness.name}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Role: {activeBusiness.role}</p>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Demo Banner */}
        {activeBusiness?.is_demo && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>DEMO WORKSPACE (Sample Data):</strong> You are exploring isolated sample Indian SME records. Create a free account or switch to your company workspace for real business bookkeeping.
            </span>
            <Link
              to="/register"
              className="px-2.5 py-1 rounded-md bg-amber-900 text-white font-medium hover:bg-amber-800"
            >
              Create Real Workspace
            </Link>
          </div>
        )}

        {/* Top Navbar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoices, expenses, suppliers..."
                className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 focus:bg-white"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-elevated p-2 z-50 max-h-80 overflow-y-auto">
                  <div className="flex justify-between items-center px-2 py-1 text-xs text-slate-400">
                    <span>Search Results</span>
                    <button onClick={() => setSearchResults(null)} className="hover:text-slate-600">
                      Close
                    </button>
                  </div>
                  {['invoices', 'expenses', 'suppliers'].every((k) => (searchResults[k] || []).length === 0) ? (
                    <p className="px-3 py-4 text-xs text-slate-500 text-center">No matching records found.</p>
                  ) : (
                    ['invoices', 'expenses', 'suppliers'].map((group) =>
                      (searchResults[group] || []).map((hit) => (
                        <button
                          key={`${group}-${hit.id}`}
                          onClick={() => {
                            setSearchResults(null);
                            setSearchQuery('');
                            navigate(hit.link);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-slate-800 truncate">{hit.label}</span>
                          {hit.amount !== undefined && (
                            <span className="text-slate-500 ml-2 shrink-0">{formatINR(hit.amount)}</span>
                          )}
                        </button>
                      ))
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Business Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setBizMenuOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium max-w-[180px] sm:max-w-[240px]"
              >
                <Building2 className="h-4 w-4 text-brand-600 shrink-0" />
                <span className="truncate">{activeBusiness?.name || 'Select Business'}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
              {bizMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl border border-slate-200 shadow-elevated py-2 z-50">
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Your Workspaces
                  </div>
                  {businesses.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        switchBusiness(b.id);
                        setBizMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{b.name}</p>
                        <p className="text-xs text-slate-500">
                          {b.role} {b.gstin ? `• ${b.gstin}` : ''}
                        </p>
                      </div>
                      {b.id === activeBusiness?.id && <Check className="h-4 w-4 text-brand-600 shrink-0" />}
                    </button>
                  ))}
                  <div className="border-t border-slate-100 mt-1 pt-1 px-2">
                    <button
                      onClick={() => {
                        setBizMenuOpen(false);
                        navigate('/onboarding');
                      }}
                      className="w-full flex items-center gap-2 px-2 py-2 text-xs font-medium text-brand-600 hover:bg-blue-50 rounded-lg"
                    >
                      <Plus className="h-4 w-4" />
                      Add New Business Workspace
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Help */}
            <button
              onClick={() => setHelpOpen(true)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              title="Help & Documentation"
            >
              <HelpCircle className="h-5 w-5" />
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setBizMenuOpen(false);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
                title="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-elevated z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      Notifications ({unreadCount})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-xs font-medium text-brand-600 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.is_read) handleMarkRead(n.id);
                            if (n.link) navigate(n.link);
                            setNotifOpen(false);
                          }}
                          className={`px-4 py-3 cursor-pointer hover:bg-slate-50 ${
                            n.is_read ? 'opacity-70' : 'bg-blue-50/30'
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setBizMenuOpen(false);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100"
              >
                <div className="h-8 w-8 rounded-full bg-navy-800 text-white flex items-center justify-center text-xs font-semibold">
                  {(user?.full_name || user?.email || 'U').slice(0, 2).toUpperCase()}
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl border border-slate-200 shadow-elevated py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-900 truncate">{user?.full_name}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/app/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-4 w-4" /> Account & Security
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Help Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">FinPilot AI Quick Guide</h3>
              <button onClick={() => setHelpOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>
                <strong>Indian Standards:</strong> All amounts are displayed in INR (₹) using Indian numbering, and dates follow <code className="bg-slate-100 px-1 rounded">DD/MM/YYYY</code>.
              </p>
              <p>
                <strong>AI Invoice Extraction:</strong> Upload PDF, JPG, or PNG invoices. When <code className="bg-slate-100 px-1 rounded">OPENAI_API_KEY</code> is configured, structured JSON extraction populates vendor, GSTIN, line items, and taxes without inventing missing fields.
              </p>
              <p>
                <strong>GST & Compliance Notice:</strong> GST Intelligence checks 15-character GSTIN format/checksums and invoice arithmetic. It does not replace official GSTN portal verification or Chartered Accountant review.
              </p>
              <p>
                <strong>Human-in-the-Loop Controls:</strong> Uncertain reconciliation matches and AI suggestions always require explicit human review before approval.
              </p>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setHelpOpen(false)}
                className="px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium hover:bg-brand-700"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

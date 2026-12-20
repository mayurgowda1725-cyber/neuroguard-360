import React, { useEffect, useState } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  Brain,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, clearAuthSession, getStoredToken, getStoredUser } from './api';
import AdminDashboard from './components/AdminDashboard';
import AuthPage from './components/AuthPage';
import CaregiverDashboard from './components/CaregiverDashboard';
import EmergencyAlerts from './components/EmergencyAlerts';
import PatientDashboard from './components/PatientDashboard';
import ReportsExport from './components/ReportsExport';
import SignalAnalyzer from './components/SignalAnalyzer';
import StressMonitor from './components/StressMonitor';
import SymptomDiary from './components/SymptomDiary';

function getNavItems(role) {
  if (role === 'caregiver') {
    return [
      { id: 'caregiver', label: 'Caregiver Dashboard', icon: Users },
      { id: 'analyzer', label: 'AI Signal Analyzer', icon: Brain },
      { id: 'reports', label: 'PDF Reports & Export', icon: FileText },
    ];
  }
  if (role === 'admin') {
    return [
      { id: 'admin', label: 'Admin Governance', icon: ShieldCheck },
      { id: 'caregiver', label: 'Caregiver View', icon: Users },
      { id: 'analyzer', label: 'AI Signal Analyzer', icon: Brain },
      { id: 'reports', label: 'Reports & Export', icon: FileText },
    ];
  }
  return [
    { id: 'dashboard', label: 'Patient Dashboard', icon: LayoutDashboard },
    { id: 'analyzer', label: 'AI Signal & Risk Analyzer', icon: Brain },
    { id: 'stress', label: 'Neurological Stress Monitor', icon: Activity },
    { id: 'diary', label: 'Seizure & Symptom Diary', icon: BookOpen },
    { id: 'alerts', label: 'Emergency & Caregiver Alerts', icon: BellRing },
    { id: 'reports', label: 'Health Reports & Export', icon: FileText },
  ];
}

function defaultTabForRole(role) {
  if (role === 'caregiver') return 'caregiver';
  if (role === 'admin') return 'admin';
  return 'dashboard';
}

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());
  const [activeTab, setActiveTab] = useState(() => defaultTabForRole(getStoredUser()?.role));
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    apiRequest('/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        clearAuthSession();
        setUser(null);
      });
  }, []);

  function handleAuthenticated(loggedInUser) {
    setUser(loggedInUser);
    setActiveTab(defaultTabForRole(loggedInUser.role));
  }

  function handleLogout() {
    clearAuthSession();
    setUser(null);
  }

  if (!user) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  const navItems = getNavItems(user.role);
  const isDemoAccount = String(user.email || '').endsWith('@neuroguard.demo');

  return (
    <div className="min-h-screen bg-[#040711] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col border-r border-slate-800/80 bg-[#060b19]/95 p-5 justify-between sticky top-0 h-screen">
        <div>
          <div className="flex items-center gap-3 px-2 mb-7">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-500 to-purple-600 flex items-center justify-center shadow-glowCyan">
              <Brain className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-white">
                NeuroGuard <span className="text-cyan-400">360</span>
              </div>
              <div className="text-[11px] text-slate-400 capitalize">{user.role} Workspace</div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                    active
                      ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/15 text-white border border-cyan-400/30 shadow-glowCyan'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl bg-[#0a1228] border border-slate-800 p-3.5">
            <div className="text-xs font-semibold text-white truncate">{user.full_name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            {isDemoAccount && (
              <span className="inline-block mt-2 rounded-full bg-purple-500/20 border border-purple-400/30 px-2 py-0.5 text-[10px] font-semibold text-purple-200">
                Demo Mode Active
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full ng-btn-secondary text-xs justify-center"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 bg-[#060b19] border-r border-slate-800 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2.5">
                  <Brain className="w-6 h-6 text-cyan-400" />
                  <span className="font-bold text-white">NeuroGuard 360</span>
                </div>
                <button type="button" onClick={() => setMobileOpen(false)} className="text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold ${
                        activeTab === item.id
                          ? 'bg-cyan-500/20 text-white border border-cyan-400/30'
                          : 'text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>
            <button type="button" onClick={handleLogout} className="ng-btn-secondary text-xs w-full">
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050916]/90 backdrop-blur-md px-4 md:px-7 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-800/70 text-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-sm md:text-base font-bold text-white">
                {navItems.find((n) => n.id === activeTab)?.label || 'NeuroGuard 360'}
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Research & Educational Neurological Monitoring Prototype — Not a Medical Diagnostic Device
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isDemoAccount && (
              <span className="hidden sm:inline-flex items-center rounded-full bg-purple-500/15 border border-purple-400/30 px-2.5 py-1 text-[11px] font-medium text-purple-200">
                Demo Sample Data
              </span>
            )}
            <span className="rounded-full bg-cyan-500/15 border border-cyan-400/30 px-3 py-1 text-[11px] font-semibold text-cyan-300 capitalize">
              {user.role}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-7 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <PatientDashboard user={user} onNavigate={setActiveTab} onUserUpdated={setUser} />
          )}
          {activeTab === 'analyzer' && <SignalAnalyzer />}
          {activeTab === 'stress' && <StressMonitor />}
          {activeTab === 'diary' && <SymptomDiary />}
          {activeTab === 'alerts' && <EmergencyAlerts user={user} />}
          {activeTab === 'reports' && <ReportsExport />}
          {activeTab === 'caregiver' && <CaregiverDashboard />}
          {activeTab === 'admin' && <AdminDashboard currentUser={user} />}
        </main>

        <footer className="border-t border-slate-800/70 px-6 py-4 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            NeuroGuard 360 • Research & Educational Prototype • Cannot confirm, diagnose, or predict seizures.
          </span>
          <span>DSP: SciPy / NumPy • ML: Scikit-learn • Persistence: SQLite</span>
        </footer>
      </div>
    </div>
  );
}

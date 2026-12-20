import React, { useEffect, useState } from 'react';
import { Activity, Cpu, Database, ShieldCheck, Users } from 'lucide-react';
import { apiRequest } from '../api';

export default function AdminDashboard({ currentUser }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAdmin() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard/admin');
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdmin();
  }, []);

  async function handleToggleActive(user) {
    try {
      await apiRequest(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !user.is_active }),
      });
      await loadAdmin();
    } catch (err) {
      setError(err.message || 'Could not update user status.');
    }
  }

  async function handleRoleChange(user, newRole) {
    try {
      await apiRequest(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      await loadAdmin();
    } catch (err) {
      setError(err.message || 'Could not update user role.');
    }
  }

  if (loading) return <div className="py-12 text-center text-sm text-cyan-300">Loading platform metrics...</div>;
  if (error && !data) return <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-5 text-sm text-rose-200">{error}</div>;

  const m = data.metrics;
  const model = data.model_metadata;
  const cv = model?.cv_metrics || {};

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
            Admin System & ML Governance Dashboard
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Live database statistics, user access control, AI model validation card, and alert audit feed.
          </p>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">{error}</div>}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-cyan-400" /> Total Users</div>
          <div className="text-2xl font-bold text-white mt-1">{m.total_users}</div>
          <div className="text-[11px] text-slate-400 mt-1">{m.patients}P • {m.caregivers}C • {m.admins}A</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5 text-purple-400" /> EEG Analyses</div>
          <div className="text-2xl font-bold text-white mt-1">{m.total_eeg_analyses}</div>
          <div className="text-[11px] text-amber-300 mt-1">{m.unusual_eeg_count} unusual flagged</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5"><Activity className="w-3.5 h-3.5 text-blue-400" /> Stress Logs</div>
          <div className="text-2xl font-bold text-white mt-1">{m.total_phys_logs}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5"><Database className="w-3.5 h-3.5 text-emerald-400" /> Diary Records</div>
          <div className="text-2xl font-bold text-white mt-1">{m.total_diary_entries}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400">Active Alerts</div>
          <div className="text-2xl font-bold text-rose-300 mt-1">{m.active_alerts}</div>
        </div>
      </div>

      {/* ML Model Card */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">ML Model Validation Card: {model.model_name}</h3>
            <p className="text-xs text-slate-400">{model.algorithm} • Corpus Size: {model.dataset_size} segments</p>
          </div>
          <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-[11px] font-medium text-amber-300">
            Synthetic Corpus — Not Clinically Validated
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
            <div className="text-slate-400">5-Fold Accuracy</div>
            <div className="text-lg font-bold text-cyan-300 mt-0.5">{((cv.accuracy || 0) * 100).toFixed(1)}%</div>
          </div>
          <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
            <div className="text-slate-400">Precision</div>
            <div className="text-lg font-bold text-white mt-0.5">{((cv.precision || 0) * 100).toFixed(1)}%</div>
          </div>
          <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
            <div className="text-slate-400">Recall</div>
            <div className="text-lg font-bold text-white mt-0.5">{((cv.recall || 0) * 100).toFixed(1)}%</div>
          </div>
          <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
            <div className="text-slate-400">F1 Score</div>
            <div className="text-lg font-bold text-purple-300 mt-0.5">{((cv.f1 || 0) * 100).toFixed(1)}%</div>
          </div>
          <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
            <div className="text-slate-400">ROC-AUC</div>
            <div className="text-lg font-bold text-blue-300 mt-0.5">{cv.roc_auc}</div>
          </div>
        </div>

        <p className="text-xs text-slate-300">{model.provenance_and_limitations}</p>
      </div>

      {/* User Management */}
      <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
        <h3 className="text-sm font-semibold text-white mb-3">Registered Users & Role Governance</h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-4">Name</th>
              <th className="py-2 pr-4">Email</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data.users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-4 font-medium text-white">{u.full_name}</td>
                <td className="py-2.5 pr-4 text-slate-400">{u.email}</td>
                <td className="py-2.5 pr-4">
                  <select
                    className="ng-input py-1 px-2 text-xs w-auto"
                    value={u.role}
                    disabled={u.id === currentUser.id}
                    onChange={(e) => handleRoleChange(u, e.target.value)}
                  >
                    <option value="patient">patient</option>
                    <option value="caregiver">caregiver</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td className="py-2.5 pr-4">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] ${u.is_active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                    {u.is_active ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td className="py-2.5 text-right">
                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      className="text-cyan-300 hover:text-cyan-200 font-medium"
                    >
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

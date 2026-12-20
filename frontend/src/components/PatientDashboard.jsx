import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CalendarClock,
  CheckCircle2,
  Edit3,
  FileText,
  HeartPulse,
  Moon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../api';
import { EEGWaveformChart, StressTrendChart } from './Charts';

export default function PatientDashboard({ user, onNavigate, onUserUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    full_name: user.full_name || '',
    age: user.age || '',
    notes: user.notes || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard/patient');
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: profileForm.full_name,
          age: profileForm.age ? Number(profileForm.age) : null,
          notes: profileForm.notes,
        }),
      });
      onUserUpdated(res.user);
      setEditingProfile(false);
      await loadDashboard();
    } catch (err) {
      setError(err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-cyan-300 text-sm">
        Loading NeuroGuard 360 patient telemetry...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="glass-panel rounded-2xl p-6 text-rose-300 text-sm">
        {error}
      </div>
    );
  }

  const summary = data?.summary || {};
  const patient = data?.patient || user;
  const latestEeg = data?.recent_eeg?.[0];
  const latestChannelName = latestEeg?.channel_names?.[0];
  const latestChannelData = latestEeg?.channels?.[latestChannelName];
  const baseline = data?.personalized_baseline;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Top Profile & Daily Monitoring Summary */}
      <div className="glass-panel rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-purple-500/25 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <Brain className="w-7 h-7 text-cyan-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-white">{patient.full_name}</h2>
              <span className="rounded-full bg-cyan-500/15 border border-cyan-400/30 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
                Patient Profile
              </span>
              {patient.age && (
                <span className="text-xs text-slate-400">Age: {patient.age}</span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">{patient.email}</p>
            {patient.notes && (
              <p className="text-xs text-slate-300 mt-2 max-w-2xl">{patient.notes}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditingProfile((v) => !v)}
            className="ng-btn-secondary text-xs"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editingProfile ? 'Close Edit' : 'Edit Profile'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analyzer')}
            className="ng-btn-primary text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Analyze EEG Signal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 border border-rose-500/45 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 transition"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            SOS / Alerts
          </button>
        </div>
      </div>

      {editingProfile && (
        <form onSubmit={handleSaveProfile} className="glass-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Full Name</label>
            <input
              type="text"
              className="ng-input"
              value={profileForm.full_name}
              onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Age</label>
            <input
              type="number"
              min={1}
              max={120}
              className="ng-input"
              value={profileForm.age}
              onChange={(e) => setProfileForm({ ...profileForm, age: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Monitoring Notes</label>
            <input
              type="text"
              className="ng-input"
              value={profileForm.notes}
              onChange={(e) => setProfileForm({ ...profileForm, notes: e.target.value })}
            />
          </div>
          <button type="submit" disabled={savingProfile} className="ng-btn-primary">
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}

      {/* Calculated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-panel glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Neurological Stress Index</span>
            <Activity className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">
              {summary.latest_stress_index !== null ? `${summary.latest_stress_index}` : '—'}
            </span>
            <span className="text-xs text-slate-400">/ 100</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Avg: {summary.avg_stress_index ?? '—'} • HR: {summary.latest_heart_rate ?? '—'} bpm • HRV: {summary.latest_hrv_ms ?? '—'} ms
          </div>
        </div>

        <div className="glass-panel glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>EEG Analyses Completed</span>
            <Brain className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{summary.total_eeg_analyses ?? 0}</span>
            <span className="text-xs text-amber-300">
              ({summary.unusual_eeg_count ?? 0} unusual flagged)
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {baseline ? `Personal baseline: ${baseline.peak_freq_hz} Hz peak` : 'Record normal EEG to build baseline'}
          </div>
        </div>

        <div className="glass-panel glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Sleep & Recovery</span>
            <Moon className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">
              {summary.latest_sleep_hours !== null ? `${summary.latest_sleep_hours}h` : '—'}
            </span>
            <span className="text-xs text-slate-400">latest</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Avg sleep: {summary.avg_sleep_hours ?? '—'}h • Activity: {summary.latest_activity_minutes ?? '—'} min
          </div>
        </div>

        <div className="glass-panel glass-card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Diary & Active Alerts</span>
            <HeartPulse className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-white">{summary.active_alerts ?? 0}</span>
            <span className="text-xs text-slate-400">active alert(s)</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {summary.total_diary_entries ?? 0} symptom diary records stored
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Latest EEG Signal Visualization</h3>
              <p className="text-xs text-slate-400">
                {latestEeg
                  ? `${latestEeg.source_label} • Channel ${latestChannelName} • ${latestEeg.sampling_rate_hz} Hz (µV)`
                  : 'No EEG analyses recorded yet.'}
              </p>
            </div>
            {latestEeg && (
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  latestEeg.prediction_category === 'Unusual pattern requiring attention'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                }`}
              >
                {latestEeg.prediction_category}
              </span>
            )}
          </div>
          {latestChannelData ? (
            <EEGWaveformChart
              channelData={latestChannelData}
              channelName={latestChannelName}
              samplingRate={latestEeg.sampling_rate_hz}
              height={250}
            />
          ) : (
            <div className="h-56 flex flex-col items-center justify-center text-sm text-slate-400 gap-3">
              <span>Upload or simulate an EEG signal to view waveform telemetry.</span>
              <button type="button" onClick={() => onNavigate('analyzer')} className="ng-btn-secondary text-xs">
                Open AI Signal Analyzer
              </button>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Neurological Stress Trend</h3>
              <p className="text-xs text-slate-400">Composite stress index, HR & sleep context</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stress')}
              className="text-xs text-cyan-300 hover:text-cyan-200"
            >
              Details →
            </button>
          </div>
          <StressTrendChart series={data?.physiological_trend || []} height={250} />
        </div>
      </div>

      {/* Bottom Row: Personalized Baseline, Recent Alerts, Monitoring History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Personalized Baseline */}
        <div className="glass-panel rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-1">Personalized Historical Baseline</h3>
          <p className="text-xs text-slate-400 mb-4">
            Derived from your non-unusual EEG recordings to track future shifts.
          </p>
          {baseline ? (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
                <div className="text-slate-400">RMS Amplitude</div>
                <div className="font-mono text-sm font-semibold text-cyan-300 mt-0.5">{baseline.rms_uv} µV</div>
              </div>
              <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
                <div className="text-slate-400">Peak Frequency</div>
                <div className="font-mono text-sm font-semibold text-purple-300 mt-0.5">{baseline.peak_freq_hz} Hz</div>
              </div>
              <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
                <div className="text-slate-400">Alpha Power</div>
                <div className="font-mono text-sm font-semibold text-blue-300 mt-0.5">
                  {(baseline.alpha_rel_power * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3">
                <div className="text-slate-400">Line Length</div>
                <div className="font-mono text-sm font-semibold text-slate-200 mt-0.5">{baseline.line_length}</div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400 rounded-xl bg-[#070d1f] border border-slate-800 p-4">
              No baseline EEG recordings yet. Analyze a resting EEG CSV or sample dataset to build your baseline.
            </div>
          )}
        </div>

        {/* Recent Alerts */}
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Recent Alerts</h3>
            <button type="button" onClick={() => onNavigate('alerts')} className="text-xs text-cyan-300">
              Manage →
            </button>
          </div>
          <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {(data?.recent_alerts || []).length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">No alerts recorded.</div>
            ) : (
              data.recent_alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 flex items-start gap-2.5"
                >
                  {alert.status === 'active' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{alert.title}</span>
                      <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {alert.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{alert.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Monitoring History */}
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Recent Monitoring History</h3>
            <button type="button" onClick={() => onNavigate('diary')} className="text-xs text-cyan-300">
              Diary →
            </button>
          </div>
          <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {(data?.recent_eeg || []).slice(0, 4).map((eeg) => (
              <div key={`eeg-${eeg.id}`} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    {eeg.source_label}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {eeg.prediction_category} ({eeg.confidence}%) {eeg.is_simulated ? '• Simulated' : ''}
                  </div>
                </div>
              </div>
            ))}
            {(data?.recent_diary || []).slice(0, 3).map((d) => (
              <div key={`diary-${d.id}`} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    Symptom: {d.symptoms}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {String(d.occurred_at).slice(0, 16).replace('T', ' ')} • {d.severity}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

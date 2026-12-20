import React, { useEffect, useState } from 'react';
import { Activity, Heart, Moon, Plus, ShieldAlert, Trash2, Zap } from 'lucide-react';
import { apiRequest } from '../api';
import { StressTrendChart } from './Charts';

export default function StressMonitor() {
  const [rangeView, setRangeView] = useState('daily');
  const [data, setData] = useState({ logs: [], chart_series: [], disclaimer: '' });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    heart_rate_bpm: '74',
    hrv_ms: '48',
    sleep_hours: '7.0',
    activity_minutes: '30',
    reported_stress: '4',
    notes: '',
  });

  async function fetchLogs(range = rangeView) {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/stress/logs?range=${range}`);
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load physiological logs.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchLogs(rangeView);
  }, [rangeView]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    const hr = Number(form.heart_rate_bpm);
    const hrv = form.hrv_ms.trim() ? Number(form.hrv_ms) : null;
    const sleep = Number(form.sleep_hours);
    const activity = Number(form.activity_minutes);
    const stress = Number(form.reported_stress);

    if (hr < 30 || hr > 220) return setError('Heart rate must be between 30 and 220 bpm.');
    if (hrv !== null && (hrv < 5 || hrv > 250)) return setError('HRV (RMSSD) must be between 5 and 250 ms.');
    if (sleep < 0 || sleep > 24) return setError('Sleep duration must be between 0 and 24 hours.');
    if (activity < 0 || activity > 1440) return setError('Activity minutes must be between 0 and 1440.');
    if (stress < 1 || stress > 10) return setError('Self-reported stress must be between 1 and 10.');

    setSubmitting(true);
    try {
      const res = await apiRequest('/stress/logs', {
        method: 'POST',
        body: JSON.stringify({
          heart_rate_bpm: hr,
          hrv_ms: hrv,
          sleep_hours: sleep,
          activity_minutes: activity,
          reported_stress: stress,
          notes: form.notes,
        }),
      });
      setSuccess(`Measurement logged (Composite Stress Index: ${res.log.stress_index}/100).`);
      setForm({ ...form, notes: '' });
      await fetchLogs(rangeView);
    } catch (err) {
      setError(err.message || 'Could not save physiological log.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id) {
    try {
      await apiRequest(`/stress/logs/${id}`, { method: 'DELETE' });
      await fetchLogs(rangeView);
    } catch (err) {
      setError(err.message || 'Could not delete log.');
    }
  }

  const latest = data.logs?.[0];

  return (
    <div className="space-y-6">
      {/* Header & Disclaimer */}
      <div className="glass-panel rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-purple-400" />
            Neurological Stress Monitor
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Track Heart Rate, Heart Rate Variability (HRV), Sleep Duration, Activity Levels, and Self-Reported Stress across daily, weekly, and monthly views.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-[#060a18] p-1 rounded-xl border border-slate-800 self-start">
          {['daily', 'weekly', 'monthly'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRangeView(r)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                rangeView === r
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-100/90">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          <strong>Important Scientific Boundary:</strong> Physiological stress indicators (HR, HRV, sleep, activity,
          and self-reported stress) provide general wellness context and <strong>cannot alone diagnose neurological stress or seizures</strong>.
          They are tracked separately from EEG waveform analysis.
        </span>
      </div>

      {/* Latest Snapshots */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-400" /> Heart Rate
          </div>
          <div className="text-xl font-bold text-white mt-1.5">{latest ? `${latest.heart_rate_bpm} bpm` : '—'}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-cyan-400" /> HRV (RMSSD)
          </div>
          <div className="text-xl font-bold text-white mt-1.5">
            {latest && latest.hrv_ms !== null ? `${latest.hrv_ms} ms` : 'Not recorded'}
          </div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-blue-400" /> Sleep Duration
          </div>
          <div className="text-xl font-bold text-white mt-1.5">{latest ? `${latest.sleep_hours} hrs` : '—'}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] text-slate-400">Activity Level</div>
          <div className="text-xl font-bold text-white mt-1.5">{latest ? `${latest.activity_minutes} min` : '—'}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] text-slate-400">Composite Stress Index</div>
          <div className="text-xl font-bold text-purple-300 mt-1.5">{latest ? `${latest.stress_index} / 100` : '—'}</div>
        </div>
      </div>

      {/* Chart + Form */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 glass-panel rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-1 capitalize">
            {rangeView} Physiological & Stress Trend
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Aggregated directly from stored physiological monitoring records.
          </p>
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">Loading trend...</div>
          ) : (
            <StressTrendChart series={data.chart_series} height={270} />
          )}
        </div>

        <div className="xl:col-span-5 glass-panel rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <Plus className="w-4 h-4 text-cyan-400" />
            Log Physiological Measurements
          </h3>
          {error && <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-500/35 p-2.5 text-xs text-rose-200">{error}</div>}
          {success && <div className="mb-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-2.5 text-xs text-emerald-200">{success}</div>}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Heart Rate (bpm)*</label>
                <input
                  type="number"
                  step="0.5"
                  className="ng-input"
                  value={form.heart_rate_bpm}
                  onChange={(e) => setForm({ ...form, heart_rate_bpm: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">HRV RMSSD (ms, opt.)</label>
                <input
                  type="number"
                  step="0.5"
                  className="ng-input"
                  placeholder="e.g., 48"
                  value={form.hrv_ms}
                  onChange={(e) => setForm({ ...form, hrv_ms: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Sleep (hrs)*</label>
                <input
                  type="number"
                  step="0.1"
                  className="ng-input"
                  value={form.sleep_hours}
                  onChange={(e) => setForm({ ...form, sleep_hours: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Activity (min)*</label>
                <input
                  type="number"
                  className="ng-input"
                  value={form.activity_minutes}
                  onChange={(e) => setForm({ ...form, activity_minutes: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Stress (1–10)*</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="ng-input"
                  value={form.reported_stress}
                  onChange={(e) => setForm({ ...form, reported_stress: e.target.value })}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Context Notes</label>
              <input
                type="text"
                className="ng-input"
                placeholder="e.g., Morning check-in after 7h sleep"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <button type="submit" disabled={submitting} className="ng-btn-primary w-full">
              {submitting ? 'Saving Measurement...' : 'Save Physiological Log'}
            </button>
          </form>
        </div>
      </div>

      {/* History Table */}
      <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
        <h3 className="text-sm font-semibold text-white mb-3">Physiological Measurement History</h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2.5 pr-4">Date</th>
              <th className="py-2.5 pr-4">HR</th>
              <th className="py-2.5 pr-4">HRV</th>
              <th className="py-2.5 pr-4">Sleep</th>
              <th className="py-2.5 pr-4">Activity</th>
              <th className="py-2.5 pr-4">Reported Stress</th>
              <th className="py-2.5 pr-4">Stress Index</th>
              <th className="py-2.5 pr-4">Notes</th>
              <th className="py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data.logs.map((row) => (
              <tr key={row.id} className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-mono text-slate-300">
                  {String(row.recorded_at).slice(0, 16).replace('T', ' ')}
                  {row.is_demo ? (
                    <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">Demo</span>
                  ) : null}
                </td>
                <td className="py-2.5 pr-4">{row.heart_rate_bpm} bpm</td>
                <td className="py-2.5 pr-4">{row.hrv_ms !== null ? `${row.hrv_ms} ms` : '—'}</td>
                <td className="py-2.5 pr-4">{row.sleep_hours} h</td>
                <td className="py-2.5 pr-4">{row.activity_minutes} min</td>
                <td className="py-2.5 pr-4">{row.reported_stress} / 10</td>
                <td className="py-2.5 pr-4 font-semibold text-purple-300">{row.stress_index}</td>
                <td className="py-2.5 pr-4 text-slate-400">{row.notes || '—'}</td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleDelete(row.id)}
                    className="text-slate-400 hover:text-rose-400 p-1"
                    title="Delete record"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

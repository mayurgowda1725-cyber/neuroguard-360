import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api';

const EMPTY_FORM = {
  occurred_at: new Date().toISOString().slice(0, 16),
  symptoms: '',
  duration_minutes: '2',
  triggers: '',
  sleep_quality: '6',
  medication_notes: '',
  observations: '',
  severity: 'Mild',
};

export default function SymptomDiary() {
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  async function loadDiary() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/diary');
      setEntries(res.entries || []);
      setSummary(res.summary || null);
    } catch (err) {
      setError(err.message || 'Failed to load symptom diary.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDiary();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (form.symptoms.trim().length < 2) {
      setError('Please describe the symptoms experienced.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        duration_minutes: Number(form.duration_minutes),
        sleep_quality: Number(form.sleep_quality),
      };
      if (editingId) {
        await apiRequest(`/diary/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/diary', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setEditingId(null);
      setForm({ ...EMPTY_FORM, occurred_at: new Date().toISOString().slice(0, 16) });
      await loadDiary();
    } catch (err) {
      setError(err.message || 'Failed to save diary record.');
    } finally {
      setSaving(false);
    }
  }

  function handleStartEdit(entry) {
    setEditingId(entry.id);
    setForm({
      occurred_at: String(entry.occurred_at).slice(0, 16),
      symptoms: entry.symptoms || '',
      duration_minutes: String(entry.duration_minutes ?? 1),
      triggers: entry.triggers || '',
      sleep_quality: String(entry.sleep_quality ?? 6),
      medication_notes: entry.medication_notes || '',
      observations: entry.observations || '',
      severity: entry.severity || 'Mild',
    });
  }

  async function handleDelete(id) {
    try {
      await apiRequest(`/diary/${id}`, { method: 'DELETE' });
      await loadDiary();
    } catch (err) {
      setError(err.message || 'Failed to delete entry.');
    }
  }

  const filtered = entries.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.symptoms.toLowerCase().includes(q) ||
      (e.triggers || '').toLowerCase().includes(q) ||
      (e.observations || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-cyan-400" />
          Seizure & Symptom Diary
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Record symptom episodes, duration, possible triggers, sleep quality, and medication notes for historical review.
        </p>

        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 mt-5">
            <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-400">Total Episodes Logged</div>
              <div className="text-xl font-bold text-white mt-1">{summary.total_entries}</div>
            </div>
            <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-400">Avg Duration</div>
              <div className="text-xl font-bold text-cyan-300 mt-1">{summary.avg_duration_minutes} min</div>
            </div>
            <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-400">Avg Sleep Quality</div>
              <div className="text-xl font-bold text-blue-300 mt-1">{summary.avg_sleep_quality} / 10</div>
            </div>
            <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-400">Top Reported Trigger</div>
              <div className="text-xs font-semibold text-purple-300 mt-1.5 truncate">
                {summary.top_triggers?.[0]?.trigger || 'None logged yet'}
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Form */}
        <div className="xl:col-span-5 glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-cyan-400" />
              {editingId ? 'Edit Symptom Record' : 'Record New Episode'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Date & Time*</label>
                <input
                  type="datetime-local"
                  className="ng-input"
                  value={form.occurred_at}
                  onChange={(e) => setForm({ ...form, occurred_at: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Severity*</label>
                <select
                  className="ng-input"
                  value={form.severity}
                  onChange={(e) => setForm({ ...form, severity: e.target.value })}
                >
                  <option value="Mild">Mild</option>
                  <option value="Moderate">Moderate</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Symptoms Experienced*</label>
              <input
                type="text"
                className="ng-input"
                placeholder="e.g., Visual aura, dizziness, brief muscle twitching"
                value={form.symptoms}
                onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Duration (minutes)*</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={1440}
                  className="ng-input"
                  value={form.duration_minutes}
                  onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Sleep Quality (1–10)*</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="ng-input"
                  value={form.sleep_quality}
                  onChange={(e) => setForm({ ...form, sleep_quality: e.target.value })}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Possible Triggers (comma-separated)</label>
              <input
                type="text"
                className="ng-input"
                placeholder="e.g., Sleep loss, bright lights, high stress"
                value={form.triggers}
                onChange={(e) => setForm({ ...form, triggers: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Medication Notes</label>
              <input
                type="text"
                className="ng-input"
                placeholder="e.g., Evening dose taken on time"
                value={form.medication_notes}
                onChange={(e) => setForm({ ...form, medication_notes: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Additional Observations</label>
              <textarea
                rows={2}
                className="ng-input"
                placeholder="Recovery notes, post-episode fatigue..."
                value={form.observations}
                onChange={(e) => setForm({ ...form, observations: e.target.value })}
              />
            </div>

            <button type="submit" disabled={saving} className="ng-btn-primary w-full">
              {saving ? 'Saving...' : editingId ? 'Update Diary Entry' : 'Save Diary Entry'}
            </button>
          </form>
        </div>

        {/* Historical Timeline */}
        <div className="xl:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-white">Historical Symptom Timeline</h3>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                className="ng-input pl-8 py-1.5 text-xs"
                placeholder="Filter symptoms or triggers..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="text-xs text-slate-400 py-8 text-center">Loading diary timeline...</div>
          ) : filtered.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">No matching symptom diary records.</div>
          ) : (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {filtered.map((entry) => (
                <div key={entry.id} className="rounded-2xl bg-[#070d1f] border border-slate-800 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          entry.severity === 'High'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                            : entry.severity === 'Moderate'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                            : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                        }`}
                      >
                        {entry.severity}
                      </span>
                      <span className="text-xs font-mono text-slate-300 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        {String(entry.occurred_at).slice(0, 16).replace('T', ' ')}
                      </span>
                      {entry.is_demo ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">Demo</span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(entry)}
                        className="text-xs text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(entry.id)}
                        className="text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="text-sm font-semibold text-white">{entry.symptoms}</div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-400">
                    <div>Duration: <span className="text-slate-200">{entry.duration_minutes} min</span></div>
                    <div>Sleep Quality: <span className="text-slate-200">{entry.sleep_quality}/10</span></div>
                    <div>Triggers: <span className="text-purple-300">{entry.triggers || 'None noted'}</span></div>
                  </div>

                  {(entry.medication_notes || entry.observations) && (
                    <div className="text-xs text-slate-300 pt-1 border-t border-slate-800/80 space-y-1">
                      {entry.medication_notes && <div><span className="text-slate-400">Medication:</span> {entry.medication_notes}</div>}
                      {entry.observations && <div><span className="text-slate-400">Notes:</span> {entry.observations}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

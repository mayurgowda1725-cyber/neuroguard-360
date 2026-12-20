import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Download,
  MessageSquare,
  Send,
  Users,
} from 'lucide-react';
import { apiDownload, apiRequest } from '../api';
import { EEGWaveformChart, StressTrendChart } from './Charts';

export default function CaregiverDashboard() {
  const [patients, setPatients] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [msgText, setMsgText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadCaregiverView() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard/caregiver');
      setPatients(res.authorized_patients || []);
    } catch (err) {
      setError(err.message || 'Failed to load caregiver dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCaregiverView();
  }, []);

  async function handleAlertUpdate(alertId, status) {
    try {
      await apiRequest(`/alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadCaregiverView();
    } catch (err) {
      setError(err.message || 'Failed to update alert.');
    }
  }

  async function handleSendMessage(e, patientId) {
    e.preventDefault();
    if (!msgText.trim()) return;
    try {
      await apiRequest('/messages', {
        method: 'POST',
        body: JSON.stringify({ patient_id: patientId, message: msgText }),
      });
      setMsgText('');
      await loadCaregiverView();
    } catch (err) {
      setError(err.message || 'Failed to send message.');
    }
  }

  if (loading) {
    return <div className="py-12 text-center text-sm text-cyan-300">Loading authorized patient telemetry...</div>;
  }

  if (error) {
    return <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-5 text-sm text-rose-200">{error}</div>;
  }

  if (!patients.length) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-purple-400 mx-auto" />
        <h3 className="text-base font-bold text-white">No Authorized Patients Linked Yet</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Ask a patient to authorize your caregiver email in their Emergency & Caregiver Alert panel, or sign in with the Caregiver Demo account.
        </p>
      </div>
    );
  }

  const active = patients[selectedIdx] || patients[0];
  const p = active.patient;
  const sum = active.summary;
  const latestEeg = active.latest_eeg;
  const chName = latestEeg?.channel_names?.[0];
  const chObj = chName ? latestEeg?.channels?.[chName] : null;

  return (
    <div className="space-y-6">
      {/* Patient Selector Header */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" />
            Caregiver Monitoring Dashboard
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Securely review authorized patient alerts, EEG findings, stress trends, and care messages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            className="ng-input w-auto text-xs"
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
          >
            {patients.map((item, idx) => (
              <option key={item.patient.id} value={idx}>
                {item.patient.full_name} ({item.patient.email})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => apiDownload(`/reports/pdf?patient_id=${p.id}`, `NeuroGuard360_Patient_${p.id}.pdf`)}
            className="ng-btn-primary text-xs"
          >
            <Download className="w-3.5 h-3.5" /> Patient PDF Report
          </button>
        </div>
      </div>

      {/* Patient KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400">Active Alerts</div>
          <div className="text-2xl font-bold text-rose-300 mt-1">{sum.active_alerts}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400">Latest Stress Index</div>
          <div className="text-2xl font-bold text-purple-300 mt-1">{sum.latest_stress_index ?? '—'} / 100</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400">Unusual EEG Findings</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">
            {sum.unusual_eeg_count} / {sum.total_eeg_analyses}
          </div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-xs text-slate-400">Avg Sleep</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1">{sum.avg_sleep_hours ?? '—'} hrs</div>
        </div>
      </div>

      {/* Alerts & Messaging */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            Patient Alerts & Emergency Requests
          </h3>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {active.alerts.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">No alerts for this patient.</div>
            ) : (
              active.alerts.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{a.title}</span>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                      {a.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{a.message}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-mono text-slate-500">
                      {String(a.created_at).slice(0, 16).replace('T', ' ')}
                    </span>
                    <div className="flex gap-2">
                      {a.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleAlertUpdate(a.id, 'acknowledged')}
                          className="text-[11px] text-cyan-300 hover:text-cyan-200"
                        >
                          Acknowledge
                        </button>
                      )}
                      {a.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => handleAlertUpdate(a.id, 'resolved')}
                          className="text-[11px] text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Resolve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            Caregiver–Patient Messages
          </h3>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {active.messages.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 text-xs">
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span className="font-semibold text-cyan-300">{m.sender_name}</span>
                  <span>{String(m.created_at).slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="text-slate-200">{m.message}</p>
              </div>
            ))}
          </div>
          <form onSubmit={(e) => handleSendMessage(e, p.id)} className="flex gap-2">
            <input
              type="text"
              className="ng-input text-xs"
              placeholder={`Message ${p.full_name}...`}
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
            />
            <button type="submit" className="ng-btn-primary text-xs shrink-0">
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>
      </div>

      {/* Latest EEG + Stress Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 glass-panel rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-1">
            <Brain className="w-4 h-4 text-cyan-400" />
            Latest Patient EEG Analysis
          </h3>
          {latestEeg ? (
            <>
              <p className="text-xs text-slate-400 mb-3">
                {latestEeg.source_label} • {latestEeg.prediction_category} ({latestEeg.confidence}%)
              </p>
              <EEGWaveformChart
                channelData={chObj}
                channelName={chName}
                samplingRate={latestEeg.sampling_rate_hz}
                height={220}
              />
              <p className="text-xs text-slate-300 mt-3">{latestEeg.plain_language_explanation}</p>
            </>
          ) : (
            <div className="text-xs text-slate-400 py-8 text-center">No EEG analyses recorded for this patient.</div>
          )}
        </div>

        <div className="xl:col-span-6 glass-panel rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-purple-400" />
            Patient Physiological Stress Trend
          </h3>
          <StressTrendChart series={active.physiological_trend} height={240} />
        </div>
      </div>
    </div>
  );
}

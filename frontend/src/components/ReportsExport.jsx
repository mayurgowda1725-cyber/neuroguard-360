import React, { useState } from 'react';
import { Download, FileJson, FileSpreadsheet, FileText, ShieldAlert } from 'lucide-react';
import { apiDownload } from '../api';

export default function ReportsExport({ patientId = null }) {
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');

  const qs = patientId ? `?patient_id=${patientId}` : '';

  async function handleDownload(key, path, fallback) {
    setError('');
    setDownloading(key);
    try {
      await apiDownload(path, fallback);
    } catch (err) {
      setError(err.message || 'Download failed.');
    } finally {
      setDownloading('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-cyan-400" />
          Health Report Generator & Data Export
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Generate a structured PDF Health Report for clinician review or export raw monitoring records in JSON and CSV formats.
        </p>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
          {/* PDF Card */}
          <div className="rounded-2xl bg-[#070d1f] border border-cyan-500/30 p-5 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-[11px] font-semibold text-cyan-300 mb-3">
                Clinical Review Summary (Non-Diagnostic)
              </div>
              <h3 className="text-base font-bold text-white">Comprehensive Neurological Health Report (PDF)</h3>
              <ul className="mt-3 space-y-1.5 text-xs text-slate-300 list-disc list-inside">
                <li>Patient profile & calculated monitoring summary</li>
                <li>EEG signal analysis results, confidence & AI plain-language explanations</li>
                <li>Heart rate, HRV, sleep, activity & stress index trends</li>
                <li>Seizure & symptom diary history and triggers</li>
                <li>Active alerts, observations & non-diagnostic disclaimer</li>
              </ul>
            </div>

            <button
              type="button"
              disabled={downloading === 'pdf'}
              onClick={() => handleDownload('pdf', `/reports/pdf${qs}`, 'NeuroGuard360_Report.pdf')}
              className="ng-btn-primary w-full mt-5"
            >
              <Download className="w-4 h-4" />
              {downloading === 'pdf' ? 'Generating PDF Report...' : 'Download PDF Health Report'}
            </button>
          </div>

          {/* Raw Data Export Card */}
          <div className="rounded-2xl bg-[#070d1f] border border-slate-800 p-5 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/15 px-3 py-1 text-[11px] font-semibold text-purple-300 mb-3">
                Portable Research Archives
              </div>
              <h3 className="text-base font-bold text-white">Export Structured Monitoring Data</h3>
              <p className="text-xs text-slate-400 mt-2">
                Download your stored monitoring history for external analysis, spreadsheets, or backup.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
                <button
                  type="button"
                  disabled={downloading === 'json'}
                  onClick={() => handleDownload('json', `/export/json${qs}`, 'NeuroGuard360_Export.json')}
                  className="ng-btn-secondary text-xs justify-start"
                >
                  <FileJson className="w-4 h-4 text-cyan-400" />
                  {downloading === 'json' ? 'Exporting...' : 'Full Archive (JSON)'}
                </button>
                <button
                  type="button"
                  disabled={downloading === 'phys'}
                  onClick={() => handleDownload('phys', `/export/csv?dataset=phys${patientId ? `&patient_id=${patientId}` : ''}`, 'NeuroGuard360_Physiological.csv')}
                  className="ng-btn-secondary text-xs justify-start"
                >
                  <FileSpreadsheet className="w-4 h-4 text-purple-400" />
                  {downloading === 'phys' ? 'Exporting...' : 'Stress Logs (CSV)'}
                </button>
                <button
                  type="button"
                  disabled={downloading === 'diary'}
                  onClick={() => handleDownload('diary', `/export/csv?dataset=diary${patientId ? `&patient_id=${patientId}` : ''}`, 'NeuroGuard360_Diary.csv')}
                  className="ng-btn-secondary text-xs justify-start"
                >
                  <FileSpreadsheet className="w-4 h-4 text-blue-400" />
                  {downloading === 'diary' ? 'Exporting...' : 'Symptom Diary (CSV)'}
                </button>
                <button
                  type="button"
                  disabled={downloading === 'eeg'}
                  onClick={() => handleDownload('eeg', `/export/csv?dataset=eeg${patientId ? `&patient_id=${patientId}` : ''}`, 'NeuroGuard360_EEG_History.csv')}
                  className="ng-btn-secondary text-xs justify-start"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  {downloading === 'eeg' ? 'Exporting...' : 'EEG Summary (CSV)'}
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-xl bg-amber-500/10 border border-amber-400/25 p-3 text-[11px] text-amber-100/90 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>Exported PDFs and datasets are clearly marked as research/educational records and are not clinical diagnoses.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

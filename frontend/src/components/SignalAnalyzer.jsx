import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  GitCompare,
  History,
  Info,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiDownload, apiRequest } from '../api';
import {
  BandPowerBarChart,
  EEGComparisonWaveformChart,
  EEGWaveformChart,
  FeatureInfluenceChart,
  PSDSpectrumChart,
} from './Charts';

const CATEGORY_BADGES = {
  'No unusual pattern identified': {
    bg: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
    icon: CheckCircle2,
  },
  'Unusual pattern requiring attention': {
    bg: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
    icon: AlertCircle,
  },
  'Insufficient data for analysis': {
    bg: 'bg-slate-600/25 border-slate-500/45 text-slate-300',
    icon: Info,
  },
};

export default function SignalAnalyzer() {
  const [activeTab, setActiveTab] = useState('analyze'); // 'analyze' | 'compare' | 'history'
  const [inputMode, setInputMode] = useState('sample'); // 'upload' | 'sample' | 'simulate'
  const [samples, setSamples] = useState([]);
  const [selectedSampleId, setSelectedSampleId] = useState('resting_alpha_eeg');

  // Upload state
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadFs, setUploadFs] = useState('');
  const [notchHz, setNotchHz] = useState('50');

  // Simulate state
  const [simProfile, setSimProfile] = useState('normal_resting');
  const [simDuration, setSimDuration] = useState('8');
  const [simFs, setSimFs] = useState('256');
  const [simChannels, setSimChannels] = useState('4');

  // Result & visualization controls
  const [currentAnalysis, setCurrentAnalysis] = useState(null);
  const [selectedChannel, setSelectedChannel] = useState('');
  const [showRaw, setShowRaw] = useState(true);
  const [showCleaned, setShowCleaned] = useState(true);

  // History & Comparison
  const [history, setHistory] = useState([]);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [compareId1, setCompareId1] = useState('');
  const [compareId2, setCompareId2] = useState('');
  const [compareResult, setCompareResult] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadSamplesAndHistory() {
    try {
      const [sRes, hRes] = await Promise.all([
        apiRequest('/eeg/samples'),
        apiRequest('/eeg/history'),
      ]);
      setSamples(sRes.samples || []);
      const list = hRes.analyses || [];
      setHistory(list);
      if (list.length >= 2) {
        setCompareId1(String(list[0].id));
        setCompareId2(String(list[1].id));
      } else if (list.length === 1) {
        setCompareId1(String(list[0].id));
      }
      if (!currentAnalysis && list.length > 0) {
        const detail = await apiRequest(`/eeg/${list[0].id}`);
        setCurrentAnalysis(detail.analysis);
        setSelectedChannel(detail.analysis.channel_names?.[0] || '');
      }
    } catch (err) {
      setError(err.message || 'Failed to load EEG catalog.');
    }
  }

  useEffect(() => {
    loadSamplesAndHistory();
  }, []);

  async function handleRunSample() {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/eeg/analyze-sample', {
        method: 'POST',
        body: JSON.stringify({ sample_id: selectedSampleId, save_to_history: true }),
      });
      setCurrentAnalysis(res.analysis);
      setSelectedChannel(res.analysis.channel_names?.[0] || '');
      await loadSamplesAndHistory();
    } catch (err) {
      setError(err.message || 'Sample EEG analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUploadSubmit(e) {
    e.preventDefault();
    setError('');
    if (!uploadFile) {
      setError('Please select a .csv EEG file to upload.');
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      if (uploadFs.trim()) {
        fd.append('sampling_rate_hz', uploadFs.trim());
      }
      fd.append('notch_hz', notchHz);
      const res = await apiRequest('/eeg/analyze-upload', {
        method: 'POST',
        body: fd,
      });
      setCurrentAnalysis(res.analysis);
      setSelectedChannel(res.analysis.channel_names?.[0] || '');
      await loadSamplesAndHistory();
    } catch (err) {
      setError(err.message || 'CSV EEG analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulateSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/eeg/simulate', {
        method: 'POST',
        body: JSON.stringify({
          profile: simProfile,
          duration_sec: Number(simDuration),
          sampling_rate_hz: Number(simFs),
          channels: Number(simChannels),
          save_to_history: true,
        }),
      });
      setCurrentAnalysis(res.analysis);
      setSelectedChannel(res.analysis.channel_names?.[0] || '');
      await loadSamplesAndHistory();
    } catch (err) {
      setError(err.message || 'Signal simulation failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleOpenHistoryItem(id) {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest(`/eeg/${id}`);
      setCurrentAnalysis(res.analysis);
      setSelectedChannel(res.analysis.channel_names?.[0] || '');
      setActiveTab('analyze');
    } catch (err) {
      setError(err.message || 'Failed to load EEG analysis.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteHistory(id) {
    try {
      await apiRequest(`/eeg/${id}`, { method: 'DELETE' });
      await loadSamplesAndHistory();
    } catch (err) {
      setError(err.message || 'Could not delete analysis.');
    }
  }

  async function handleCompare() {
    if (!compareId1 || !compareId2 || compareId1 === compareId2) {
      setError('Please select two different EEG analyses to compare.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest(`/eeg/compare?id1=${compareId1}&id2=${compareId2}`);
      setCompareResult(res);
    } catch (err) {
      setError(err.message || 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  }

  const chKey = selectedChannel || currentAnalysis?.channel_names?.[0];
  const chObj = chKey ? currentAnalysis?.channels?.[chKey] : null;
  const catStyle = CATEGORY_BADGES[currentAnalysis?.prediction_category] || CATEGORY_BADGES['Insufficient data for analysis'];
  const CatIcon = catStyle.icon;

  const filteredHistory = history.filter((item) => {
    if (historyFilter === 'unusual') return item.prediction_category === 'Unusual pattern requiring attention';
    if (historyFilter === 'normal') return item.prediction_category === 'No unusual pattern identified';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Brain className="w-5 h-5 text-cyan-400" />
            AI Signal Analysis & Neurological Risk Pattern Analyzer
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Preprocess CSV EEG waveforms, inspect spectral band powers, run Scikit-learn pattern analysis, and compare against baseline.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-[#060a18] p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('analyze')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'analyze' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" /> Signal Analyzer
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compare')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'compare' ? 'bg-purple-500/20 text-purple-300 border border-purple-400/30' : 'text-slate-400 hover:text-white'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" /> EEG Comparison
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeTab === 'history' ? 'bg-blue-500/20 text-blue-300 border border-blue-400/30' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" /> Pattern History ({history.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* TAB 1: ANALYZE */}
      {activeTab === 'analyze' && (
        <div className="space-y-6">
          {/* Input Selector Panel */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex flex-wrap gap-2 mb-5">
              <button
                type="button"
                onClick={() => setInputMode('upload')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                  inputMode === 'upload'
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-[#070d1f] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Upload className="w-4 h-4" /> Upload EEG CSV
              </button>
              <button
                type="button"
                onClick={() => setInputMode('sample')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                  inputMode === 'sample'
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-[#070d1f] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" /> Sample Datasets
              </button>
              <button
                type="button"
                onClick={() => setInputMode('simulate')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                  inputMode === 'simulate'
                    ? 'bg-purple-500/20 border-purple-400/40 text-purple-200'
                    : 'bg-[#070d1f] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-4 h-4" /> Simulate Signal (Demo)
              </button>
            </div>

            {inputMode === 'upload' && (
              <form onSubmit={handleUploadSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    EEG CSV File (time_sec optional + voltage channels in µV)
                  </label>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="ng-input file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:text-cyan-300 file:text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Sampling Rate (Hz)
                  </label>
                  <input
                    type="number"
                    min={32}
                    max={2048}
                    placeholder="Auto / 256"
                    className="ng-input"
                    value={uploadFs}
                    onChange={(e) => setUploadFs(e.target.value)}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Notch Filter
                  </label>
                  <select className="ng-input" value={notchHz} onChange={(e) => setNotchHz(e.target.value)}>
                    <option value="50">50 Hz Mains</option>
                    <option value="60">60 Hz Mains</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <button type="submit" disabled={loading} className="ng-btn-primary w-full">
                    <Play className="w-4 h-4" />
                    {loading ? 'Processing CSV...' : 'Preprocess & Analyze CSV'}
                  </button>
                </div>
              </form>
            )}

            {inputMode === 'sample' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-7">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Select Curated Sample Dataset (Clearly Labeled Synthetic Demo)
                  </label>
                  <select
                    className="ng-input"
                    value={selectedSampleId}
                    onChange={(e) => setSelectedSampleId(e.target.value)}
                  >
                    {samples.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {samples.find((s) => s.id === selectedSampleId)?.description}
                  </p>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={() => apiDownload(`/eeg/samples/${selectedSampleId}/csv`, `${selectedSampleId}.csv`)}
                    className="ng-btn-secondary w-full text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                </div>
                <div className="md:col-span-3">
                  <button type="button" disabled={loading} onClick={handleRunSample} className="ng-btn-primary w-full">
                    <Play className="w-4 h-4" />
                    {loading ? 'Analyzing...' : 'Analyze Sample'}
                  </button>
                </div>
              </div>
            )}

            {inputMode === 'simulate' && (
              <form onSubmit={handleSimulateSubmit} className="space-y-3">
                <div className="rounded-xl bg-purple-500/10 border border-purple-400/30 px-3.5 py-2 text-xs text-purple-200">
                  <strong>Simulation Transparency:</strong> Generated signals are synthetic mathematical waveforms for
                  educational testing, NOT real patient EEG measurements.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Waveform Regime</label>
                    <select className="ng-input" value={simProfile} onChange={(e) => setSimProfile(e.target.value)}>
                      <option value="normal_resting">Normal Resting (10 Hz Alpha)</option>
                      <option value="stress_beta">Cognitive Stress (Elevated Beta)</option>
                      <option value="unusual_spike_wave">Unusual 3 Hz Spike-and-Wave Burst</option>
                      <option value="short_insufficient">Short Noisy Segment (Insufficient Gate)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Duration (s)</label>
                    <input type="number" min={1} max={20} className="ng-input" value={simDuration} onChange={(e) => setSimDuration(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Sampling (Hz)</label>
                    <select className="ng-input" value={simFs} onChange={(e) => setSimFs(e.target.value)}>
                      <option value="128">128 Hz</option>
                      <option value="256">256 Hz</option>
                      <option value="512">512 Hz</option>
                    </select>
                  </div>
                  <div>
                    <button type="submit" disabled={loading} className="ng-btn-primary w-full">
                      <Sparkles className="w-4 h-4" />
                      {loading ? 'Generating...' : 'Generate & Analyze'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Analysis Results & Risk Pattern Analyzer */}
          {currentAnalysis && (
            <>
              {/* Prediction Banner */}
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className={`rounded-2xl p-3 border ${catStyle.bg}`}>
                      <CatIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-3 py-0.5 text-xs font-bold ${catStyle.bg}`}>
                          {currentAnalysis.prediction_category}
                        </span>
                        {currentAnalysis.is_simulated && (
                          <span className="rounded-full bg-purple-500/20 border border-purple-400/35 px-2.5 py-0.5 text-[11px] font-medium text-purple-200">
                            Synthetic / Simulated Signal
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-white mt-2">{currentAnalysis.source_label}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Channels: {(currentAnalysis.channel_names || []).join(', ')} • Sampling Rate:{' '}
                        <span className="text-cyan-300 font-mono">{currentAnalysis.sampling_rate_hz} Hz</span> • Units:{' '}
                        <span className="text-cyan-300 font-mono">µV</span> • Duration:{' '}
                        <span className="text-cyan-300 font-mono">{currentAnalysis.duration_sec}s</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Model Confidence</div>
                      <div className="text-2xl font-extrabold text-white font-mono">
                        {currentAnalysis.confidence}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Unusual Score</div>
                      <div className="text-2xl font-extrabold text-purple-300 font-mono">
                        {currentAnalysis.unusual_probability}%
                      </div>
                    </div>
                  </div>
                </div>

                {/* Plain-language AI explanation */}
                <div className="rounded-xl bg-[#070d1f] border border-slate-800 p-4 text-xs md:text-sm text-slate-200 leading-relaxed">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 mb-1">
                    AI Plain-Language Explanation
                  </div>
                  {currentAnalysis.plain_language_explanation}
                </div>

                <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-[11px] text-amber-100/90 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Clinical Boundary:</strong> EEG pattern analysis is distinct from heart-rate/sleep stress tracking.
                    This model is trained on a synthetic waveform corpus for research & educational use — it is{' '}
                    <strong>not clinically validated</strong> and cannot confirm or predict an actual seizure.
                  </span>
                </div>
              </div>

              {/* Waveform & Spectral Charts */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-7 glass-panel rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-sm font-semibold text-white">EEG Signal Waveform (Raw vs Preprocessed)</h4>
                      <p className="text-xs text-slate-400">
                        {(chObj?.preprocessing_steps || []).join(' → ') || 'Bandpass + notch cleaned signal'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className="ng-input py-1.5 px-2.5 text-xs w-auto"
                        value={chKey || ''}
                        onChange={(e) => setSelectedChannel(e.target.value)}
                      >
                        {(currentAnalysis.channel_names || []).map((c) => (
                          <option key={c} value={c}>
                            Channel: {c}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                        <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} /> Raw
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs text-cyan-300 cursor-pointer">
                        <input type="checkbox" checked={showCleaned} onChange={(e) => setShowCleaned(e.target.checked)} /> Cleaned
                      </label>
                    </div>
                  </div>
                  <EEGWaveformChart
                    channelData={chObj}
                    channelName={chKey}
                    samplingRate={currentAnalysis.sampling_rate_hz}
                    showRaw={showRaw}
                    showCleaned={showCleaned}
                    height={270}
                  />
                </div>

                <div className="xl:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
                  <div>
                    <h4 className="text-sm font-semibold text-white mb-2">Power Spectral Density (Welch)</h4>
                    <PSDSpectrumChart psd={chObj?.psd} height={135} />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white mb-2">EEG Frequency Band Distribution</h4>
                    <BandPowerBarChart bandPowers={chObj?.psd?.band_powers} height={135} />
                  </div>
                </div>
              </div>

              {/* Feature Explanations, Baseline Comparison & Next Steps */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="glass-panel rounded-2xl p-5">
                  <h4 className="text-sm font-semibold text-white mb-1">Influencing Signal Features</h4>
                  <p className="text-xs text-slate-400 mb-3">Top features contributing to the model prediction.</p>
                  {currentAnalysis.feature_explanations?.length ? (
                    <FeatureInfluenceChart explanations={currentAnalysis.feature_explanations} height={210} />
                  ) : (
                    <p className="text-xs text-slate-400">No feature explanations available for insufficient data.</p>
                  )}
                </div>

                <div className="glass-panel rounded-2xl p-5">
                  <h4 className="text-sm font-semibold text-white mb-1">Changes vs Historical Baseline</h4>
                  <p className="text-xs text-slate-400 mb-3">
                    {currentAnalysis.baseline_comparison?.summary}
                  </p>
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {(currentAnalysis.baseline_comparison?.deltas || []).map((d) => (
                      <div key={d.feature} className="rounded-xl bg-[#070d1f] border border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <div className="text-slate-200 font-medium">{d.label}</div>
                          <div className="text-[11px] text-slate-400">
                            Base {d.baseline_value} → Now {d.current_value}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-semibold ${
                            Math.abs(d.pct_change) >= 30 ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          {d.pct_change > 0 ? `+${d.pct_change}%` : `${d.pct_change}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl p-5">
                  <h4 className="text-sm font-semibold text-white mb-3">Suggested Next Steps</h4>
                  <ul className="space-y-2.5 text-xs text-slate-300">
                    {(currentAnalysis.suggested_next_steps || []).map((step, idx) => (
                      <li key={idx} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 flex items-start gap-2.5">
                        <span className="h-5 w-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: EEG SIGNAL COMPARISON */}
      {activeTab === 'compare' && (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs text-slate-300 mb-1">Baseline / First Recording</label>
              <select className="ng-input" value={compareId1} onChange={(e) => setCompareId1(e.target.value)}>
                {history.map((h) => (
                  <option key={h.id} value={h.id}>
                    #{h.id} — {h.source_label} ({h.prediction_category})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs text-slate-300 mb-1">Target / Second Recording</label>
              <select className="ng-input" value={compareId2} onChange={(e) => setCompareId2(e.target.value)}>
                {history.map((h) => (
                  <option key={h.id} value={h.id}>
                    #{h.id} — {h.source_label} ({h.prediction_category})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <button type="button" onClick={handleCompare} disabled={loading} className="ng-btn-primary w-full">
                Compare
              </button>
            </div>
          </div>

          {compareResult && (
            <div className="space-y-5">
              <div className="glass-panel rounded-2xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">Overlaid Cleaned Waveform Comparison</h3>
                <EEGComparisonWaveformChart
                  firstAnalysis={compareResult.first}
                  secondAnalysis={compareResult.second}
                  height={270}
                />
              </div>
              <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
                <h3 className="text-sm font-semibold text-white mb-3">Quantitative Feature Deltas</h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4">Feature</th>
                      <th className="py-2 pr-4">Recording #{compareResult.first.id}</th>
                      <th className="py-2 pr-4">Recording #{compareResult.second.id}</th>
                      <th className="py-2 pr-4">Delta</th>
                      <th className="py-2">% Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {compareResult.feature_deltas.slice(0, 12).map((row) => (
                      <tr key={row.feature}>
                        <td className="py-2 pr-4 font-mono text-slate-200">{row.feature}</td>
                        <td className="py-2 pr-4">{row.first_value}</td>
                        <td className="py-2 pr-4">{row.second_value}</td>
                        <td className="py-2 pr-4">{row.difference}</td>
                        <td className={`py-2 font-semibold ${Math.abs(row.pct_change) >= 25 ? 'text-amber-300' : 'text-cyan-300'}`}>
                          {row.pct_change > 0 ? `+${row.pct_change}%` : `${row.pct_change}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: UNUSUAL PATTERN & ANALYSIS HISTORY */}
      {activeTab === 'history' && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-white">EEG Analysis & Unusual Pattern History</h3>
            <div className="flex gap-1.5">
              {[
                { id: 'all', label: 'All Recordings' },
                { id: 'unusual', label: 'Unusual Patterns Only' },
                { id: 'normal', label: 'Normal Only' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    historyFilter === f.id ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30' : 'bg-[#070d1f] text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4">Date (UTC)</th>
                  <th className="py-2.5 pr-4">Source</th>
                  <th className="py-2.5 pr-4">Pattern Result</th>
                  <th className="py-2.5 pr-4">Confidence</th>
                  <th className="py-2.5 pr-4">Sampling / Dur</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 font-mono text-slate-300">
                      {String(item.created_at).slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="text-white font-medium">{item.source_label}</span>
                      {item.is_simulated && (
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200">
                          Simulated
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          item.prediction_category === 'Unusual pattern requiring attention'
                            ? 'bg-amber-500/15 text-amber-300'
                            : item.prediction_category === 'No unusual pattern identified'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {item.prediction_category}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{item.confidence}%</td>
                    <td className="py-2.5 pr-4">{item.sampling_rate_hz} Hz • {item.duration_sec}s</td>
                    <td className="py-2.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenHistoryItem(item.id)}
                        className="text-cyan-300 hover:text-cyan-200 font-medium"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistory(item.id)}
                        className="text-slate-400 hover:text-rose-400"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

import React from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  Legend
);

const BASE_GRID = 'rgba(148, 163, 184, 0.1)';
const TICK_COLOR = '#94a3b8';

export function EEGWaveformChart({
  channelData,
  channelName,
  samplingRate,
  showRaw = true,
  showCleaned = true,
  height = 260,
}) {
  if (!channelData?.cleaned_waveform) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-400">
        No waveform points available.
      </div>
    );
  }

  const timeLabels = channelData.cleaned_waveform.time_sec.map((t) => `${t}s`);
  const datasets = [];
  if (showRaw && channelData.raw_waveform) {
    datasets.push({
      label: `${channelName} Raw (µV)`,
      data: channelData.raw_waveform.values,
      borderColor: 'rgba(148, 163, 184, 0.45)',
      borderWidth: 1.2,
      pointRadius: 0,
      tension: 0.15,
    });
  }
  if (showCleaned) {
    datasets.push({
      label: `${channelName} Filtered Clean (µV)`,
      data: channelData.cleaned_waveform.values,
      borderColor: '#22d3ee',
      backgroundColor: 'rgba(34, 211, 238, 0.08)',
      borderWidth: 1.8,
      pointRadius: 0,
      fill: true,
      tension: 0.18,
    });
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: 'rgba(7, 12, 27, 0.95)',
        borderColor: 'rgba(34, 211, 238, 0.35)',
        borderWidth: 1,
      },
    },
    scales: {
      x: {
        ticks: { color: TICK_COLOR, maxTicksLimit: 10, font: { size: 10 } },
        grid: { color: BASE_GRID },
        title: { display: true, text: `Time (s) • fs = ${samplingRate} Hz`, color: '#64748b', font: { size: 11 } },
      },
      y: {
        ticks: { color: TICK_COLOR, font: { size: 10 } },
        grid: { color: BASE_GRID },
        title: { display: true, text: 'Amplitude (µV)', color: '#64748b', font: { size: 11 } },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={{ labels: timeLabels, datasets }} options={options} />
    </div>
  );
}

export function EEGComparisonWaveformChart({ firstAnalysis, secondAnalysis, height = 260 }) {
  const ch1 = firstAnalysis?.channel_names?.[0];
  const ch2 = secondAnalysis?.channel_names?.[0];
  const w1 = firstAnalysis?.channels?.[ch1]?.cleaned_waveform;
  const w2 = secondAnalysis?.channels?.[ch2]?.cleaned_waveform;

  if (!w1 || !w2) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-400">
        Select two saved analyses with waveform previews to compare.
      </div>
    );
  }

  const maxLen = Math.min(w1.values.length, w2.values.length);
  const labels = w1.time_sec.slice(0, maxLen).map((t) => `${t}s`);

  const data = {
    labels,
    datasets: [
      {
        label: `#${firstAnalysis.id} ${firstAnalysis.source_label} (${ch1})`,
        data: w1.values.slice(0, maxLen),
        borderColor: '#22d3ee',
        borderWidth: 1.8,
        pointRadius: 0,
        tension: 0.15,
      },
      {
        label: `#${secondAnalysis.id} ${secondAnalysis.source_label} (${ch2})`,
        data: w2.values.slice(0, maxLen),
        borderColor: '#a855f7',
        borderWidth: 1.8,
        pointRadius: 0,
        tension: 0.15,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: '#cbd5e1', font: { size: 11 } } },
    },
    scales: {
      x: { ticks: { color: TICK_COLOR, maxTicksLimit: 10 }, grid: { color: BASE_GRID } },
      y: {
        ticks: { color: TICK_COLOR },
        grid: { color: BASE_GRID },
        title: { display: true, text: 'Cleaned EEG (µV)', color: '#64748b', font: { size: 11 } },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={data} options={options} />
    </div>
  );
}

export function PSDSpectrumChart({ psd, height = 220 }) {
  if (!psd?.freqs_hz?.length) return null;
  const data = {
    labels: psd.freqs_hz.map((f) => `${f}`),
    datasets: [
      {
        label: 'Welch PSD (µV²/Hz)',
        data: psd.psd_uv2_hz,
        borderColor: '#a855f7',
        backgroundColor: 'rgba(168, 85, 247, 0.2)',
        borderWidth: 2,
        pointRadius: 0,
        fill: true,
        tension: 0.25,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { labels: { color: '#cbd5e1', font: { size: 11 } } },
    },
    scales: {
      x: {
        ticks: { color: TICK_COLOR, maxTicksLimit: 10 },
        grid: { color: BASE_GRID },
        title: { display: true, text: 'Frequency (Hz)', color: '#64748b', font: { size: 11 } },
      },
      y: {
        ticks: { color: TICK_COLOR },
        grid: { color: BASE_GRID },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={data} options={options} />
    </div>
  );
}

export function BandPowerBarChart({ bandPowers, height = 220 }) {
  if (!bandPowers) return null;
  const labels = Object.keys(bandPowers);
  const values = Object.values(bandPowers);

  const data = {
    labels,
    datasets: [
      {
        label: 'Relative Band Power (%)',
        data: values,
        backgroundColor: [
          'rgba(244, 63, 94, 0.72)',
          'rgba(245, 158, 11, 0.72)',
          'rgba(34, 211, 238, 0.75)',
          'rgba(96, 165, 250, 0.75)',
          'rgba(168, 85, 247, 0.75)',
        ],
        borderRadius: 8,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
    },
    scales: {
      x: { ticks: { color: TICK_COLOR, font: { size: 10 } }, grid: { display: false } },
      y: {
        ticks: { color: TICK_COLOR },
        grid: { color: BASE_GRID },
        max: 100,
        title: { display: true, text: 'Power (%)', color: '#64748b', font: { size: 11 } },
      },
    },
  };

  return (
    <div style={{ height }}>
      <Bar data={data} options={options} />
    </div>
  );
}

export function StressTrendChart({ series, height = 260 }) {
  if (!series?.length) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-400">
        No physiological records logged yet.
      </div>
    );
  }

  const labels = series.map((s) => (s.label || String(s.recorded_at || '').slice(0, 10)));
  const data = {
    labels,
    datasets: [
      {
        label: 'Stress Index (0-100)',
        data: series.map((s) => s.stress_index),
        borderColor: '#a855f7',
        backgroundColor: 'rgba(168, 85, 247, 0.16)',
        borderWidth: 2.2,
        pointRadius: 3,
        fill: true,
        tension: 0.3,
      },
      {
        label: 'Heart Rate (bpm)',
        data: series.map((s) => s.heart_rate_bpm),
        borderColor: '#22d3ee',
        borderWidth: 2,
        pointRadius: 2.5,
        tension: 0.3,
      },
      {
        label: 'Sleep (hrs × 10)',
        data: series.map((s) => Number((s.sleep_hours * 10).toFixed(1))),
        borderColor: '#60a5fa',
        borderDash: [5, 4],
        borderWidth: 1.8,
        pointRadius: 2,
        tension: 0.3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: '#cbd5e1', font: { size: 11 } } },
    },
    scales: {
      x: { ticks: { color: TICK_COLOR, font: { size: 10 } }, grid: { color: BASE_GRID } },
      y: { ticks: { color: TICK_COLOR }, grid: { color: BASE_GRID }, min: 0, max: 130 },
    },
  };

  return (
    <div style={{ height }}>
      <Line data={data} options={options} />
    </div>
  );
}

export function FeatureInfluenceChart({ explanations, height = 210 }) {
  if (!explanations?.length) return null;
  const labels = explanations.map((e) => e.label.replace(/\s*\(.*?\)/, ''));
  const data = {
    labels,
    datasets: [
      {
        label: 'Influence Score (Importance × |Z|)',
        data: explanations.map((e) => e.influence_score),
        backgroundColor: explanations.map((e) =>
          e.direction === 'elevated'
            ? 'rgba(244, 63, 94, 0.72)'
            : e.direction === 'reduced'
            ? 'rgba(168, 85, 247, 0.72)'
            : 'rgba(34, 211, 238, 0.72)'
        ),
        borderRadius: 6,
      },
    ],
  };

  const options = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { ticks: { color: TICK_COLOR }, grid: { color: BASE_GRID } },
      y: { ticks: { color: '#cbd5e1', font: { size: 11 } }, grid: { display: false } },
    },
  };

  return (
    <div style={{ height }}>
      <Bar data={data} options={options} />
    </div>
  );
}

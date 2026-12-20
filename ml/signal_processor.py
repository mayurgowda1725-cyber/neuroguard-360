"""
NeuroGuard 360 - EEG Signal Preprocessing & Feature Extraction Engine.

Handles CSV parsing, missing-value repair, DC offset removal, Butterworth bandpass
filtering, powerline notch filtering, Welch PSD spectral analysis, and time/frequency
feature extraction for research and educational prototyping.
"""

from __future__ import annotations

import io
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy import signal, stats

FEATURE_NAMES: List[str] = [
    "rms_uv",
    "peak_to_peak_uv",
    "line_length",
    "hjorth_activity",
    "hjorth_mobility",
    "hjorth_complexity",
    "zero_crossing_rate",
    "kurtosis",
    "spike_rate_per_sec",
    "delta_rel_power",
    "theta_rel_power",
    "alpha_rel_power",
    "beta_rel_power",
    "gamma_rel_power",
    "spectral_entropy",
    "peak_freq_hz",
    "theta_beta_ratio",
    "alpha_delta_ratio",
]

FEATURE_LABELS: Dict[str, str] = {
    "rms_uv": "RMS Amplitude (µV)",
    "peak_to_peak_uv": "Peak-to-Peak Swing (µV)",
    "line_length": "Line Length (µV/sample)",
    "hjorth_activity": "Hjorth Activity (µV²)",
    "hjorth_mobility": "Hjorth Mobility",
    "hjorth_complexity": "Hjorth Complexity",
    "zero_crossing_rate": "Zero-Crossing Rate",
    "kurtosis": "Amplitude Kurtosis",
    "spike_rate_per_sec": "Sharp Transient Rate (/s)",
    "delta_rel_power": "Delta Band Power (0.5–4 Hz)",
    "theta_rel_power": "Theta Band Power (4–8 Hz)",
    "alpha_rel_power": "Alpha Band Power (8–13 Hz)",
    "beta_rel_power": "Beta Band Power (13–30 Hz)",
    "gamma_rel_power": "Gamma Band Power (30–45 Hz)",
    "spectral_entropy": "Spectral Entropy",
    "peak_freq_hz": "Dominant Frequency (Hz)",
    "theta_beta_ratio": "Theta / Beta Ratio",
    "alpha_delta_ratio": "Alpha / Delta Ratio",
}

TIME_COL_CANDIDATES = {"time", "timestamp", "t", "sec", "seconds", "time_s", "time_sec"}


def parse_eeg_csv(
    csv_bytes: bytes,
    sampling_rate_hz: Optional[float] = None,
) -> Dict[str, Any]:
    """Parse an uploaded EEG CSV file into numeric channel arrays and metadata."""
    try:
        text = csv_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = csv_bytes.decode("latin-1", errors="replace")

    df = pd.read_csv(io.StringIO(text))
    if df.empty:
        raise ValueError("Uploaded CSV file contains no data rows.")

    # Detect time column if present
    detected_fs = sampling_rate_hz
    time_col = None
    for col in df.columns:
        if str(col).strip().lower() in TIME_COL_CANDIDATES:
            time_col = col
            break

    if time_col is not None:
        t_vals = pd.to_numeric(df[time_col], errors="coerce").dropna().to_numpy()
        if len(t_vals) >= 4:
            diffs = np.diff(t_vals)
            pos_diffs = diffs[diffs > 0]
            if len(pos_diffs) > 0:
                median_dt = float(np.median(pos_diffs))
                if 0.0002 <= median_dt <= 0.1:
                    inferred = round(1.0 / median_dt, 2)
                    if detected_fs is None:
                        detected_fs = inferred

    if detected_fs is None:
        detected_fs = 256.0
    detected_fs = float(np.clip(detected_fs, 32.0, 2048.0))

    # Extract numeric EEG channel columns
    channel_names: List[str] = []
    channels_raw: Dict[str, np.ndarray] = {}
    for col in df.columns:
        if col == time_col:
            continue
        series = pd.to_numeric(df[col], errors="coerce")
        if series.notna().sum() >= 2:
            clean_name = str(col).strip() or f"Ch{len(channel_names) + 1}"
            channel_names.append(clean_name)
            channels_raw[clean_name] = series.to_numpy(dtype=np.float64)

    if not channel_names:
        raise ValueError(
            "No numeric EEG signal columns were found in the CSV. "
            "Include at least one numeric voltage column (e.g., Fp1, C3, O1, EEG_1)."
        )

    n_samples = len(next(iter(channels_raw.values())))
    duration_sec = round(n_samples / detected_fs, 3)

    nan_counts = [int(np.isnan(arr).sum()) for arr in channels_raw.values()]
    total_cells = n_samples * len(channel_names)
    nan_ratio = float(sum(nan_counts) / max(1, total_cells))

    return {
        "channel_names": channel_names,
        "channels_raw": channels_raw,
        "sampling_rate_hz": detected_fs,
        "n_samples": n_samples,
        "duration_sec": duration_sec,
        "nan_ratio": round(nan_ratio, 4),
        "has_time_column": time_col is not None,
    }


def _interpolate_nans(arr: np.ndarray) -> np.ndarray:
    """Linearly interpolate missing NaN/Inf values in a 1D signal."""
    out = arr.copy()
    bad = ~np.isfinite(out)
    if bad.all():
        return np.zeros_like(out)
    if bad.any():
        idx = np.arange(len(out))
        out[bad] = np.interp(idx[bad], idx[~bad], out[~bad])
    return out


def preprocess_channel(
    raw: np.ndarray,
    fs: float,
    notch_hz: float = 50.0,
    lowcut_hz: float = 0.5,
    highcut_hz: float = 45.0,
) -> Dict[str, Any]:
    """Interpolate NaNs, remove DC offset/trend, apply bandpass and notch filters."""
    repaired = _interpolate_nans(raw)
    detrended = signal.detrend(repaired - np.mean(repaired), type="linear")

    nyquist = 0.5 * fs
    eff_high = min(highcut_hz, nyquist * 0.9)
    eff_low = min(lowcut_hz, eff_high * 0.25)

    filtered = detrended.copy()
    notes: List[str] = ["DC offset & linear trend removed"]

    if len(filtered) >= 32 and eff_high > eff_low > 0:
        sos = signal.butter(4, [eff_low, eff_high], btype="bandpass", fs=fs, output="sos")
        try:
            filtered = signal.sosfiltfilt(sos, filtered)
            notes.append(f"4th-order Butterworth bandpass ({eff_low:.1f}–{eff_high:.1f} Hz)")
        except ValueError:
            pass

    if len(filtered) >= 32 and notch_hz < nyquist * 0.95:
        try:
            b_n, a_n = signal.iirnotch(notch_hz, Q=30.0, fs=fs)
            filtered = signal.filtfilt(b_n, a_n, filtered)
            notes.append(f"{notch_hz:.0f} Hz powerline notch filter")
        except ValueError:
            pass

    return {
        "repaired_raw": repaired,
        "cleaned": filtered,
        "preprocessing_steps": notes,
    }


def extract_channel_features(cleaned: np.ndarray, fs: float) -> Tuple[Dict[str, float], Dict[str, Any]]:
    """Extract time-domain and Welch spectral EEG features from a preprocessed 1D signal."""
    x = np.asarray(cleaned, dtype=np.float64)
    n = len(x)
    duration = max(n / fs, 1e-6)

    rms = float(np.sqrt(np.mean(x**2)))
    p99, p01 = np.percentile(x, [99, 1])
    peak_to_peak = float(p99 - p01)

    dx = np.diff(x)
    ddx = np.diff(dx) if len(dx) > 1 else np.array([0.0])

    line_length = float(np.mean(np.abs(dx))) if len(dx) > 0 else 0.0
    var_x = float(np.var(x)) + 1e-12
    var_dx = float(np.var(dx)) + 1e-12
    var_ddx = float(np.var(ddx)) + 1e-12

    hjorth_activity = float(np.var(x))
    hjorth_mobility = float(np.sqrt(var_dx / var_x))
    mobility_dx = float(np.sqrt(var_ddx / var_dx))
    hjorth_complexity = float(mobility_dx / max(hjorth_mobility, 1e-9))

    signs = np.signbit(x)
    zcr = float(np.sum(signs[1:] != signs[:-1]) / max(1, n - 1))

    kurt = float(stats.kurtosis(x, fisher=True, bias=False)) if n >= 8 else 0.0
    if not np.isfinite(kurt):
        kurt = 0.0

    # Sharp transient / spike detector using robust MAD threshold + 80 ms refractory window
    med = float(np.median(x))
    mad = float(np.median(np.abs(x - med))) * 1.4826
    threshold = max(3.5 * mad, 25.0)
    above = np.where(np.abs(x - med) > threshold)[0]
    min_gap = max(1, int(0.08 * fs))
    spike_count = 0
    last_idx = -min_gap * 2
    for idx in above:
        if idx - last_idx >= min_gap:
            spike_count += 1
            last_idx = int(idx)
    spike_rate = float(spike_count / duration)

    # Welch Power Spectral Density
    nperseg = min(n, max(64, int(fs * 2)))
    freqs, psd = signal.welch(x, fs=fs, nperseg=nperseg)

    valid_mask = (freqs >= 0.5) & (freqs <= min(45.0, 0.48 * fs))
    if not valid_mask.any():
        valid_mask = np.ones_like(freqs, dtype=bool)
    f_sub = freqs[valid_mask]
    p_sub = np.maximum(psd[valid_mask], 1e-15)
    total_power = float(np.trapezoid(p_sub, f_sub)) if hasattr(np, "trapezoid") else float(np.trapz(p_sub, f_sub))
    total_power = max(total_power, 1e-12)

    def _band_rel(lo: float, hi: float) -> float:
        m = (f_sub >= lo) & (f_sub < hi)
        if m.sum() < 2:
            idx = np.argmin(np.abs(f_sub - 0.5 * (lo + hi)))
            return float(p_sub[idx] / np.sum(p_sub))
        val = float(np.trapezoid(p_sub[m], f_sub[m])) if hasattr(np, "trapezoid") else float(np.trapz(p_sub[m], f_sub[m]))
        return float(np.clip(val / total_power, 0.0, 1.0))

    delta_p = _band_rel(0.5, 4.0)
    theta_p = _band_rel(4.0, 8.0)
    alpha_p = _band_rel(8.0, 13.0)
    beta_p = _band_rel(13.0, 30.0)
    gamma_p = _band_rel(30.0, 45.0)

    p_norm = p_sub / np.sum(p_sub)
    spec_entropy = float(-np.sum(p_norm * np.log2(p_norm + 1e-15)) / max(np.log2(len(p_norm)), 1.0))
    peak_freq = float(f_sub[int(np.argmax(p_sub))])

    theta_beta = float(theta_p / max(beta_p, 1e-4))
    alpha_delta = float(alpha_p / max(delta_p, 1e-4))

    features = {
        "rms_uv": round(rms, 4),
        "peak_to_peak_uv": round(peak_to_peak, 4),
        "line_length": round(line_length, 4),
        "hjorth_activity": round(hjorth_activity, 4),
        "hjorth_mobility": round(hjorth_mobility, 4),
        "hjorth_complexity": round(hjorth_complexity, 4),
        "zero_crossing_rate": round(zcr, 4),
        "kurtosis": round(kurt, 4),
        "spike_rate_per_sec": round(spike_rate, 4),
        "delta_rel_power": round(delta_p, 4),
        "theta_rel_power": round(theta_p, 4),
        "alpha_rel_power": round(alpha_p, 4),
        "beta_rel_power": round(beta_p, 4),
        "gamma_rel_power": round(gamma_p, 4),
        "spectral_entropy": round(spec_entropy, 4),
        "peak_freq_hz": round(peak_freq, 3),
        "theta_beta_ratio": round(min(theta_beta, 25.0), 4),
        "alpha_delta_ratio": round(min(alpha_delta, 25.0), 4),
    }

    # Downsample PSD to <= 90 bins for responsive plotting
    step = max(1, len(f_sub) // 90)
    psd_payload = {
        "freqs_hz": [round(float(v), 2) for v in f_sub[::step]],
        "psd_uv2_hz": [round(float(v), 4) for v in p_sub[::step]],
        "band_powers": {
            "Delta (0.5-4 Hz)": round(delta_p * 100.0, 2),
            "Theta (4-8 Hz)": round(theta_p * 100.0, 2),
            "Alpha (8-13 Hz)": round(alpha_p * 100.0, 2),
            "Beta (13-30 Hz)": round(beta_p * 100.0, 2),
            "Gamma (30-45 Hz)": round(gamma_p * 100.0, 2),
        },
    }
    return features, psd_payload


def downsample_series(arr: np.ndarray, fs: float, max_points: int = 500) -> Dict[str, List[float]]:
    """Downsample a 1D signal cleanly for interactive UI charts."""
    n = len(arr)
    step = max(1, int(np.ceil(n / max_points)))
    idx = np.arange(0, n, step)
    return {
        "time_sec": [round(float(i / fs), 3) for i in idx],
        "values": [round(float(arr[i]), 3) for i in idx],
    }


def analyze_signal_package(
    parsed: Dict[str, Any],
    notch_hz: float = 50.0,
) -> Dict[str, Any]:
    """Run quality checks, preprocessing, feature extraction, and waveform packaging."""
    fs = parsed["sampling_rate_hz"]
    n_samples = parsed["n_samples"]
    duration_sec = parsed["duration_sec"]
    nan_ratio = parsed["nan_ratio"]
    channel_names = parsed["channel_names"]
    channels_raw = parsed["channels_raw"]

    # Primary quality gate for Insufficient Data
    insufficient_reasons: List[str] = []
    if n_samples < 128 or duration_sec < 2.0:
        insufficient_reasons.append(
            f"Signal too short ({n_samples} samples, {duration_sec:.2f}s); at least 2.0s and 128 samples are required."
        )
    if nan_ratio > 0.40:
        insufficient_reasons.append(
            f"Excessive missing values ({nan_ratio * 100:.1f}% NaN); threshold is 40%."
        )

    channel_results: Dict[str, Any] = {}
    channel_feature_list: List[Dict[str, float]] = []
    active_variances: List[float] = []

    for ch in channel_names[:8]:  # Support up to 8 channels cleanly in UI & analysis
        raw_arr = channels_raw[ch]
        prep = preprocess_channel(raw_arr, fs=fs, notch_hz=notch_hz)
        cleaned = prep["cleaned"]
        active_variances.append(float(np.std(cleaned)))
        feats, psd = extract_channel_features(cleaned, fs=fs)
        channel_feature_list.append(feats)
        channel_results[ch] = {
            "raw_waveform": downsample_series(prep["repaired_raw"], fs),
            "cleaned_waveform": downsample_series(cleaned, fs),
            "psd": psd,
            "features": feats,
            "preprocessing_steps": prep["preprocessing_steps"],
        }

    if all(v < 1e-4 for v in active_variances):
        insufficient_reasons.append("Signal appears flatlined (near-zero variance across all channels).")

    # Aggregate features across channels (mean for stability, max for spike_rate)
    agg_features: Dict[str, float] = {}
    for fname in FEATURE_NAMES:
        vals = [cf[fname] for cf in channel_feature_list]
        if fname in {"spike_rate_per_sec", "kurtosis", "line_length"}:
            agg_features[fname] = round(float(np.max(vals)), 4)
        else:
            agg_features[fname] = round(float(np.mean(vals)), 4)

    primary_ch = channel_names[0]
    return {
        "sampling_rate_hz": fs,
        "units": "µV",
        "n_samples": n_samples,
        "duration_sec": duration_sec,
        "nan_ratio": nan_ratio,
        "channel_names": channel_names[:8],
        "primary_channel": primary_ch,
        "sufficient_data": len(insufficient_reasons) == 0,
        "insufficient_reasons": insufficient_reasons,
        "aggregated_features": agg_features,
        "channels": channel_results,
    }


def generate_synthetic_eeg(
    profile: str = "normal_resting",
    duration_sec: float = 8.0,
    fs: float = 256.0,
    channels: int = 4,
    seed: Optional[int] = None,
) -> Tuple[bytes, Dict[str, Any]]:
    """
    Generate a clearly labeled synthetic EEG CSV waveform for research/demo testing.

    Profiles:
      - normal_resting: Alpha-dominant (10 Hz) resting EEG with low noise
      - stress_beta: Elevated Beta (18-24 Hz) + mild blink/EMG variance
      - unusual_spike_wave: Periodic 3 Hz spike-and-wave bursts + high-amplitude slowing
      - short_insufficient: 0.8s noisy segment to test the Insufficient Data gate
    """
    rng = np.random.default_rng(seed)
    if profile == "short_insufficient":
        duration_sec = 0.8
    n = int(round(duration_sec * fs))
    t = np.arange(n) / fs

    ch_labels = ["Fp1", "Fp2", "C3", "C4", "O1", "O2", "T3", "T4"][: max(1, min(channels, 8))]
    data: Dict[str, np.ndarray] = {"time_sec": np.round(t, 5)}

    for idx, ch in enumerate(ch_labels):
        phase = rng.uniform(0, 2 * np.pi)
        # Pink-ish background noise (1/f approximation)
        white = rng.normal(0, 1, n)
        b_pink = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
        a_pink = [1.0, -2.494956002, 2.017265875, -0.522189400]
        pink = signal.lfilter(b_pink, a_pink, white) * 18.0

        # Subtle 50 Hz mains interference + slow baseline drift (removed by preprocessor!)
        line_noise = 3.5 * np.sin(2 * np.pi * 50.0 * t + idx)
        drift = 12.0 * np.sin(2 * np.pi * 0.12 * t + phase)

        if profile == "normal_resting":
            sig = (
                22.0 * np.sin(2 * np.pi * 10.2 * t + phase)
                + 8.0 * np.sin(2 * np.pi * 6.0 * t + phase * 0.5)
                + 5.0 * np.sin(2 * np.pi * 17.5 * t)
                + pink * 0.7
            )
        elif profile == "stress_beta":
            sig = (
                18.0 * np.sin(2 * np.pi * 21.0 * t + phase)
                + 12.0 * np.sin(2 * np.pi * 15.5 * t + phase * 0.7)
                + 9.0 * np.sin(2 * np.pi * 10.0 * t)
                + pink * 1.1
            )
        elif profile == "unusual_spike_wave":
            # Rhythmic 3.1 Hz slow wave + periodic sharp transient spikes
            slow_wave = 55.0 * np.sin(2 * np.pi * 3.1 * t + phase * 0.3)
            # Spike train around ~3 Hz inside bursts
            burst_env = 0.5 * (1.0 + np.tanh(4.0 * np.sin(2 * np.pi * 0.35 * t + 0.4)))
            spike_times = np.arange(0.4, duration_sec - 0.2, 0.33)
            spikes = np.zeros_like(t)
            for st in spike_times:
                env_val = np.interp(st, t, burst_env)
                if env_val > 0.45:
                    spikes += (135.0 * env_val) * np.exp(-((t - st) / 0.016) ** 2)
            sig = burst_env * (slow_wave + spikes) + 12.0 * np.sin(2 * np.pi * 6.2 * t) + pink * 0.8
        else:  # short_insufficient
            sig = pink * 0.5 + rng.normal(0, 4.0, n)

        data[ch] = np.round(sig + line_noise + drift, 3)

    df = pd.DataFrame(data)
    csv_bytes = df.to_csv(index=False).encode("utf-8")
    meta = {
        "profile": profile,
        "is_simulated": True,
        "sampling_rate_hz": fs,
        "duration_sec": duration_sec,
        "channels": ch_labels,
        "units": "µV",
        "disclaimer": "Synthetic / simulated EEG signal generated for research & educational demonstration. Not a real patient measurement.",
    }
    return csv_bytes, meta

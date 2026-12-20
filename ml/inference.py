"""
NeuroGuard 360 - EEG Pattern Inference & Explainability Engine.

Runs the trained Scikit-learn pipeline on extracted EEG features, compares
results against the user's personalized historical baseline (if available),
and generates transparent, non-diagnostic plain-language explanations.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np

from ml.signal_processor import FEATURE_LABELS, FEATURE_NAMES, analyze_signal_package, parse_eeg_csv
from ml.train_model import CLASS_NAMES, METADATA_PATH, MODEL_PATH, train_and_save_model


@lru_cache(maxsize=1)
def load_model_bundle() -> tuple[Any, Dict[str, Any]]:
    """Load the serialized Scikit-learn pipeline and metadata, training if absent."""
    if not MODEL_PATH.exists() or not METADATA_PATH.exists():
        train_and_save_model()
    pipeline = joblib.load(MODEL_PATH)
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    return pipeline, metadata


def compute_baseline_comparison(
    current_features: Dict[str, float],
    historical_baselines: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """Compare current EEG features against the patient's personalized baseline."""
    if not historical_baselines:
        return {
            "has_personal_baseline": False,
            "summary": (
                "No personal EEG baseline is established yet. Future normal-pattern recordings "
                "will refine your personalized reference profile."
            ),
            "deltas": [],
        }

    key_metrics = [
        ("rms_uv", "RMS Amplitude (µV)"),
        ("line_length", "Line Length (µV/sample)"),
        ("spike_rate_per_sec", "Sharp Transient Rate (/s)"),
        ("alpha_rel_power", "Alpha Relative Power"),
        ("delta_rel_power", "Delta Relative Power"),
        ("beta_rel_power", "Beta Relative Power"),
    ]
    deltas: List[Dict[str, Any]] = []
    notable_shifts: List[str] = []

    for key, label in key_metrics:
        base_val = float(historical_baselines.get(key, 0.0))
        curr_val = float(current_features.get(key, 0.0))
        pct_change = ((curr_val - base_val) / max(abs(base_val), 1e-4)) * 100.0
        deltas.append(
            {
                "feature": key,
                "label": label,
                "baseline_value": round(base_val, 4),
                "current_value": round(curr_val, 4),
                "pct_change": round(pct_change, 1),
            }
        )
        if abs(pct_change) >= 30.0:
            direction = "higher" if pct_change > 0 else "lower"
            notable_shifts.append(f"{label} is {abs(pct_change):.0f}% {direction} than your historical baseline")

    summary = (
        "; ".join(notable_shifts[:3]) + "."
        if notable_shifts
        else "Current signal features remain broadly aligned with your historical baseline."
    )
    return {
        "has_personal_baseline": True,
        "summary": summary,
        "deltas": deltas,
    }


def run_eeg_analysis(
    csv_bytes: bytes,
    sampling_rate_hz: Optional[float] = None,
    notch_hz: float = 50.0,
    historical_baseline: Optional[Dict[str, float]] = None,
    is_simulated: bool = False,
    source_label: str = "Uploaded CSV",
) -> Dict[str, Any]:
    """End-to-end EEG parsing, cleaning, feature extraction, ML prediction, and explanation."""
    parsed = parse_eeg_csv(csv_bytes, sampling_rate_hz=sampling_rate_hz)
    signal_pkg = analyze_signal_package(parsed, notch_hz=notch_hz)
    pipeline, metadata = load_model_bundle()

    features = signal_pkg["aggregated_features"]
    baseline_comp = compute_baseline_comparison(features, historical_baseline)

    # Gate 1: Insufficient data check
    if not signal_pkg["sufficient_data"]:
        category = "Insufficient data for analysis"
        reasons = " ".join(signal_pkg["insufficient_reasons"])
        return {
            **signal_pkg,
            "is_simulated": is_simulated,
            "source_label": source_label,
            "prediction_category": category,
            "confidence": 0.0,
            "unusual_probability": 0.0,
            "feature_explanations": [],
            "baseline_comparison": baseline_comp,
            "plain_language_explanation": (
                f"Analysis could not be completed reliably: {reasons} "
                "Please upload a longer, multi-second EEG recording with valid numeric voltage values."
            ),
            "suggested_next_steps": [
                "Verify the CSV includes at least 2 seconds (≥128 samples) of EEG data per channel.",
                "Check that the sampling frequency (Hz) matches your recording equipment.",
                "Ensure columns contain numeric µV readings without excessive missing values or flatlines.",
            ],
            "model_info": {
                "model_name": metadata["model_name"],
                "provenance_and_limitations": metadata["provenance_and_limitations"],
            },
        }

    # Gate 2: ML Inference
    X_vec = np.array([[features[f] for f in FEATURE_NAMES]], dtype=np.float64)
    probs = pipeline.predict_proba(X_vec)[0]
    unusual_prob = float(probs[1])
    pred_class = 1 if unusual_prob >= 0.5 else 0
    category = CLASS_NAMES[pred_class]
    confidence = round(float(max(probs[0], probs[1])) * 100.0, 1)

    # Explain top influencing features using (RF feature importance * standardized deviation from normal corpus)
    importances = metadata["feature_importances"]
    ref_means = metadata["reference_normal_means"]
    ref_stds = metadata["reference_normal_stds"]

    scored_features: List[Dict[str, Any]] = []
    for fname in FEATURE_NAMES:
        val = float(features[fname])
        mean_0 = float(ref_means[fname])
        std_0 = float(ref_stds[fname])
        z_dev = (val - mean_0) / max(std_0, 1e-4)
        imp = float(importances.get(fname, 0.0))
        impact = imp * min(abs(z_dev), 5.0)
        direction = "elevated" if z_dev > 0.5 else ("reduced" if z_dev < -0.5 else "typical")
        scored_features.append(
            {
                "feature": fname,
                "label": FEATURE_LABELS[fname],
                "value": val,
                "reference_mean": mean_0,
                "z_score": round(z_dev, 2),
                "model_importance": round(imp * 100.0, 2),
                "influence_score": round(impact, 4),
                "direction": direction,
            }
        )

    scored_features.sort(key=lambda item: item["influence_score"], reverse=True)
    top_explanations = scored_features[:6]

    # Build clear, honest plain-language explanation
    top_desc = ", ".join(
        f"{item['label']} ({item['direction']}: {item['value']} vs ref {item['reference_mean']})"
        for item in top_explanations[:3]
    )
    sim_note = (
        " Note: This signal is a synthetic/simulated demonstration waveform, not a real patient recording."
        if is_simulated
        else ""
    )

    if pred_class == 1:
        plain_text = (
            f"The EEG pattern analyzer flagged an unusual signal profile ({confidence:.1f}% model confidence), "
            f"primarily driven by {top_desc}. This indicates elevated rhythmic slowing or sharp transient "
            f"morphology relative to typical resting EEG baselines.{sim_note} "
            "This research prototype cannot confirm or predict a seizure—please review the recording with a qualified neurologist."
        )
        next_steps = [
            "Log any concurrent physical sensations, sleep loss, or triggers in the Seizure & Symptom Diary.",
            "Compare this recording against an earlier personal baseline scan in the EEG Comparison view.",
            "Export a PDF Health Report to share structured waveform metrics with your healthcare clinician.",
            "If you feel unwell or unsafe, use the Emergency & Caregiver Alert panel or contact medical services immediately.",
        ]
    else:
        beta_note = ""
        if features["beta_rel_power"] > 0.28:
            beta_note = (
                " Mildly elevated Beta (13–30 Hz) activity was observed, which can reflect cognitive load, "
                "alertness, or physiological stress rather than epileptiform activity."
            )
        plain_text = (
            f"No unusual seizure-related EEG waveform pattern was identified ({confidence:.1f}% model confidence). "
            f"Key observed characteristics include {top_desc}.{beta_note}{sim_note} "
            "Continue routine monitoring and track sleep and stress trends for long-term context."
        )
        next_steps = [
            "Save this recording to enrich your personalized historical EEG baseline.",
            "Monitor daily Heart Rate, HRV, and sleep duration in the Neurological Stress Monitor.",
            "Re-run analysis if new symptoms or unusual fatigue appear.",
        ]

    return {
        **signal_pkg,
        "is_simulated": is_simulated,
        "source_label": source_label,
        "prediction_category": category,
        "confidence": confidence,
        "unusual_probability": round(unusual_prob * 100.0, 1),
        "feature_explanations": top_explanations,
        "baseline_comparison": baseline_comp,
        "plain_language_explanation": plain_text,
        "suggested_next_steps": next_steps,
        "model_info": {
            "model_name": metadata["model_name"],
            "cv_accuracy": metadata["cv_metrics"]["accuracy"],
            "provenance_and_limitations": metadata["provenance_and_limitations"],
        },
    }

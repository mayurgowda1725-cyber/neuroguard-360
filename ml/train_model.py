"""
NeuroGuard 360 - Reproducible EEG Pattern Classification Pipeline.

Trains a StandardScaler + RandomForestClassifier pipeline on a deterministic,
multi-regime synthetic EEG waveform corpus modeled after standard neurophysiology
spectral and transient characteristics (resting alpha, cognitive/stress beta,
and paroxysmal spike-and-wave / rhythmic slowing patterns).

IMPORTANT SCIENTIFIC TRANSPARENCY:
This model is trained on a synthetic waveform corpus for research and educational
prototyping. It is NOT clinically validated on patient cohorts and must NOT be
used to diagnose, confirm, or predict actual seizures.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.signal_processor import (
    FEATURE_LABELS,
    FEATURE_NAMES,
    extract_channel_features,
    generate_synthetic_eeg,
    parse_eeg_csv,
    preprocess_channel,
)

MODEL_DIR = Path(__file__).resolve().parent
MODEL_PATH = MODEL_DIR / "eeg_pattern_model.joblib"
METADATA_PATH = MODEL_DIR / "model_metadata.json"

CLASS_NAMES = {
    0: "No unusual pattern identified",
    1: "Unusual pattern requiring attention",
}


def build_reproducible_corpus(samples_per_regime: int = 120) -> tuple[np.ndarray, np.ndarray, List[str]]:
    """Build a deterministic labeled dataset from diverse synthetic EEG regimes."""
    rng = np.random.default_rng(42)
    X_rows: List[List[float]] = []
    y_rows: List[int] = []
    regime_tags: List[str] = []

    regimes = [
        ("normal_resting", 0, samples_per_regime),
        ("stress_beta", 0, samples_per_regime),
        ("unusual_spike_wave", 1, samples_per_regime * 2),
    ]

    for profile, label, count in regimes:
        for i in range(count):
            fs = float(rng.choice([128.0, 256.0]))
            dur = float(rng.uniform(4.5, 9.0))
            seed = int(rng.integers(1, 10_000_000))
            csv_bytes, _ = generate_synthetic_eeg(
                profile=profile,
                duration_sec=dur,
                fs=fs,
                channels=2,
                seed=seed,
            )
            parsed = parse_eeg_csv(csv_bytes, sampling_rate_hz=fs)
            ch = parsed["channel_names"][0]
            prep = preprocess_channel(parsed["channels_raw"][ch], fs=fs)
            feats, _ = extract_channel_features(prep["cleaned"], fs=fs)

            # Inject mild inter-subject physiological variability
            row = []
            for fname in FEATURE_NAMES:
                val = feats[fname]
                jitter = rng.normal(1.0, 0.04)
                row.append(max(0.0, val * jitter) if fname != "kurtosis" else val * jitter)
            X_rows.append(row)
            y_rows.append(label)
            regime_tags.append(profile)

    return np.asarray(X_rows, dtype=np.float64), np.asarray(y_rows, dtype=np.int64), regime_tags


def train_and_save_model() -> Dict[str, Any]:
    """Train the EEG pattern classifier, evaluate via 5-fold CV, and persist artifacts."""
    X, y, _ = build_reproducible_corpus(samples_per_regime=120)

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "clf",
                RandomForestClassifier(
                    n_estimators=220,
                    max_depth=10,
                    min_samples_leaf=3,
                    class_weight="balanced",
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    y_prob_cv = cross_val_predict(pipeline, X, y, cv=cv, method="predict_proba")[:, 1]
    y_pred_cv = (y_prob_cv >= 0.5).astype(int)

    # Fit final pipeline on full corpus
    pipeline.fit(X, y)

    rf: RandomForestClassifier = pipeline.named_steps["clf"]
    scaler: StandardScaler = pipeline.named_steps["scaler"]

    # Reference mean/std of Class 0 (typical resting/stress baseline) for feature deviation explanations
    normal_mask = y == 0
    normal_means = {
        fname: round(float(np.mean(X[normal_mask, idx])), 4)
        for idx, fname in enumerate(FEATURE_NAMES)
    }
    normal_stds = {
        fname: round(float(max(np.std(X[normal_mask, idx]), 1e-4)), 4)
        for idx, fname in enumerate(FEATURE_NAMES)
    }

    importances = {
        fname: round(float(imp), 4)
        for fname, imp in sorted(
            zip(FEATURE_NAMES, rf.feature_importances_),
            key=lambda kv: kv[1],
            reverse=True,
        )
    }

    metadata: Dict[str, Any] = {
        "model_name": "NeuroGuard-EEG-RF-v1",
        "algorithm": "StandardScaler + RandomForestClassifier (220 trees)",
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "random_state": 42,
        "dataset_size": int(len(y)),
        "class_distribution": {
            CLASS_NAMES[0]: int((y == 0).sum()),
            CLASS_NAMES[1]: int((y == 1).sum()),
        },
        "feature_names": FEATURE_NAMES,
        "feature_labels": FEATURE_LABELS,
        "feature_importances": importances,
        "reference_normal_means": normal_means,
        "reference_normal_stds": normal_stds,
        "scaler_mean": [round(float(v), 6) for v in scaler.mean_],
        "cv_metrics": {
            "folds": 5,
            "accuracy": round(float(accuracy_score(y, y_pred_cv)), 4),
            "precision": round(float(precision_score(y, y_pred_cv, zero_division=0)), 4),
            "recall": round(float(recall_score(y, y_pred_cv, zero_division=0)), 4),
            "f1": round(float(f1_score(y, y_pred_cv, zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(y, y_prob_cv)), 4),
            "confusion_matrix": confusion_matrix(y, y_pred_cv).tolist(),
        },
        "provenance_and_limitations": (
            "Trained on a reproducible multi-regime synthetic EEG waveform corpus "
            "(resting alpha, elevated cognitive-stress beta, and paroxysmal spike-and-wave slowing). "
            "NOT clinically validated on human patient cohorts; intended strictly for research "
            "and educational pattern exploration."
        ),
    }

    joblib.dump(pipeline, MODEL_PATH)
    METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    meta = train_and_save_model()
    print("Model trained successfully:", json.dumps(meta["cv_metrics"], indent=2))

"""
NeuroGuard 360 - Initial Demo Accounts, Sample EEG Files, and Seed History.

All seeded records are explicitly flagged (is_demo=1 / is_simulated=1) so the
UI distinguishes demonstration data from user-recorded measurements.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict

from backend.auth import hash_password
from backend.database import get_conn
from ml.inference import run_eeg_analysis
from ml.signal_processor import generate_synthetic_eeg

SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_data"

SAMPLE_CATALOG = [
    {
        "id": "resting_alpha_eeg",
        "name": "Sample 1: Resting Alpha-Dominant EEG (Normal Baseline)",
        "description": "8s 4-channel synthetic resting EEG with clean 10 Hz alpha rhythm and low transient count.",
        "filename": "sample_resting_alpha.csv",
        "profile": "normal_resting",
        "sampling_rate_hz": 256.0,
        "seed": 101,
    },
    {
        "id": "cognitive_stress_beta",
        "name": "Sample 2: Cognitive Load / Elevated Beta EEG",
        "description": "8s 4-channel synthetic EEG showing elevated 18-24 Hz beta power consistent with cognitive stress.",
        "filename": "sample_stress_beta.csv",
        "profile": "stress_beta",
        "sampling_rate_hz": 256.0,
        "seed": 202,
    },
    {
        "id": "unusual_spike_wave",
        "name": "Sample 3: Paroxysmal 3 Hz Spike-and-Wave Burst",
        "description": "8s 4-channel synthetic EEG containing periodic high-amplitude rhythmic slowing and sharp transients.",
        "filename": "sample_unusual_spike_wave.csv",
        "profile": "unusual_spike_wave",
        "sampling_rate_hz": 256.0,
        "seed": 303,
    },
    {
        "id": "insufficient_short_segment",
        "name": "Sample 4: Short Noisy Segment (Insufficient Data Gate)",
        "description": "0.8s fragment designed to verify the 'Insufficient data for analysis' safety check.",
        "filename": "sample_short_insufficient.csv",
        "profile": "short_insufficient",
        "sampling_rate_hz": 256.0,
        "seed": 404,
    },
]


def ensure_sample_csv_files() -> None:
    SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    for item in SAMPLE_CATALOG:
        fpath = SAMPLE_DIR / item["filename"]
        if not fpath.exists():
            csv_bytes, _ = generate_synthetic_eeg(
                profile=item["profile"],
                duration_sec=8.0,
                fs=item["sampling_rate_hz"],
                channels=4,
                seed=item["seed"],
            )
            fpath.write_bytes(csv_bytes)


def compute_stress_index(
    heart_rate_bpm: float,
    hrv_ms: float | None,
    sleep_hours: float,
    activity_minutes: float,
    reported_stress: int,
) -> float:
    """Compute a transparent 0-100 composite physiological stress score (non-diagnostic)."""
    hr_score = min(max((heart_rate_bpm - 58.0) / 47.0, 0.0), 1.0) * 25.0
    hrv_score = (min(max((75.0 - hrv_ms) / 55.0, 0.0), 1.0) * 25.0) if hrv_ms is not None else 12.0
    sleep_score = min(max((8.0 - sleep_hours) / 4.5, 0.0), 1.0) * 22.0
    rep_score = min(max((reported_stress - 1.0) / 9.0, 0.0), 1.0) * 28.0
    # Regular moderate activity slightly buffers stress score
    activity_buffer = min(max(activity_minutes / 45.0, 0.0), 1.0) * 6.0
    total = max(5.0, min(99.0, hr_score + hrv_score + sleep_score + rep_score - activity_buffer))
    return round(total, 1)


def seed_initial_data() -> None:
    """Seed demo users and realistic sample monitoring history if database is empty."""
    ensure_sample_csv_files()

    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count > 0:
            return

        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()

        # 1. Demo Users
        users = [
            ("patient@neuroguard.demo", "Aarav Mehta (Demo Patient)", hash_password("DemoPatient@123"), "patient", 29, "Demo patient profile with 14-day synthetic physiological and EEG monitoring history."),
            ("caregiver@neuroguard.demo", "Dr. Priya Nair (Demo Caregiver)", hash_password("DemoCaregiver@123"), "caregiver", 38, "Authorized caregiver & monitoring coordinator."),
            ("admin@neuroguard.demo", "NeuroGuard System Admin", hash_password("DemoAdmin@123"), "admin", 35, "Platform administrator."),
        ]
        user_ids: Dict[str, int] = {}
        for email, name, pw_hash, role, age, notes in users:
            cur = conn.execute(
                """
                INSERT INTO users (email, full_name, password_hash, role, age, notes, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (email, name, pw_hash, role, age, notes, now_iso),
            )
            user_ids[role] = cur.lastrowid

        patient_id = user_ids["patient"]
        caregiver_id = user_ids["caregiver"]

        # Link caregiver to demo patient
        conn.execute(
            """
            INSERT INTO caregiver_links (patient_id, caregiver_id, relationship, can_view_eeg, can_view_diary, created_at)
            VALUES (?, ?, 'Primary Caregiver & Family Specialist', 1, 1, ?)
            """,
            (patient_id, caregiver_id, now_iso),
        )

        # 2. Emergency contacts
        contacts = [
            (patient_id, "Dr. Priya Nair", "Primary Caregiver", "+1-555-0148", "caregiver@neuroguard.demo", 1, now_iso),
            (patient_id, "Rohan Mehta", "Brother / Emergency Contact", "+1-555-0192", "rohan.mehta@example.org", 2, now_iso),
        ]
        conn.executemany(
            """
            INSERT INTO emergency_contacts (user_id, name, relationship, phone, email, priority, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            contacts,
        )

        # 3. Seed 14 days of physiological logs
        phys_series = [
            (13, 68, 56, 7.6, 42, 3, "Calm baseline day"),
            (12, 70, 54, 7.4, 35, 3, "Normal routine"),
            (11, 72, 51, 7.1, 30, 4, "Light workday"),
            (10, 74, 48, 6.8, 25, 5, "Afternoon deadline"),
            (9, 71, 53, 7.5, 45, 3, "Evening walk helped sleep"),
            (8, 76, 44, 6.2, 20, 6, "Delayed bedtime"),
            (7, 81, 38, 5.4, 15, 7, "Sleep deficit & screen fatigue"),
            (6, 75, 46, 6.9, 30, 5, "Recovering rest"),
            (5, 70, 55, 7.8, 50, 3, "Well rested"),
            (4, 73, 49, 7.0, 35, 4, "Steady day"),
            (3, 84, 35, 5.1, 10, 8, "High workload & poor sleep"),
            (2, 79, 41, 6.0, 20, 6, "Mild morning headache"),
            (1, 72, 52, 7.3, 40, 4, "Hydrated and rested"),
            (0, 74, 49, 7.1, 35, 4, "Today morning check-in"),
        ]
        for days_ago, hr, hrv, sleep_h, act_m, rep_s, note in phys_series:
            dt = (now - timedelta(days=days_ago)).replace(hour=9, minute=30, second=0, microsecond=0).isoformat()
            s_idx = compute_stress_index(hr, hrv, sleep_h, act_m, rep_s)
            conn.execute(
                """
                INSERT INTO physiological_logs
                (user_id, recorded_at, heart_rate_bpm, hrv_ms, sleep_hours, activity_minutes, reported_stress, stress_index, notes, is_demo, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (patient_id, dt, hr, hrv, sleep_h, act_m, rep_s, s_idx, note, dt),
            )

        # 4. Seed 3 EEG analyses (2 normal baseline + 1 unusual spike-wave)
        baseline_feats = None
        seed_eegs = [
            (6, "sample_resting_alpha.csv", "Demo Sample: Resting Alpha Baseline"),
            (3, "sample_stress_beta.csv", "Demo Sample: Elevated Cognitive Beta"),
            (1, "sample_unusual_spike_wave.csv", "Demo Sample: Unusual Spike-and-Wave Pattern"),
        ]
        for days_ago, fname, label in seed_eegs:
            csv_bytes = (SAMPLE_DIR / fname).read_bytes()
            res = run_eeg_analysis(
                csv_bytes=csv_bytes,
                sampling_rate_hz=256.0,
                historical_baseline=baseline_feats,
                is_simulated=True,
                source_label=label,
            )
            created_ts = (now - timedelta(days=days_ago)).isoformat()
            # Keep only first 2 channels in compact preview for DB speed
            compact_channels = {
                ch: res["channels"][ch] for ch in res["channel_names"][:2]
            }
            conn.execute(
                """
                INSERT INTO eeg_analyses
                (user_id, source_label, is_simulated, is_demo, sampling_rate_hz, duration_sec,
                 channels_json, prediction_category, confidence, unusual_probability,
                 features_json, explanations_json, baseline_json, plain_explanation,
                 next_steps_json, waveform_preview_json, created_at)
                VALUES (?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    patient_id,
                    label,
                    res["sampling_rate_hz"],
                    res["duration_sec"],
                    json.dumps(res["channel_names"]),
                    res["prediction_category"],
                    res["confidence"],
                    res["unusual_probability"],
                    json.dumps(res["aggregated_features"]),
                    json.dumps(res["feature_explanations"]),
                    json.dumps(res["baseline_comparison"]),
                    res["plain_language_explanation"],
                    json.dumps(res["suggested_next_steps"]),
                    json.dumps(compact_channels),
                    created_ts,
                ),
            )
            if res["prediction_category"] == "No unusual pattern identified" and baseline_feats is None:
                baseline_feats = res["aggregated_features"]

        # 5. Seed Symptom Diary entries
        diary_rows = [
            (
                (now - timedelta(days=7, hours=4)).isoformat(),
                "Brief visual aura, dizziness, mild confusion",
                2.5,
                "Sleep deprivation (<5.5h), bright flickering monitor",
                4,
                "Took prescribed evening dose on schedule",
                "Rested in dark room for 30 minutes; symptoms resolved.",
                "Moderate",
            ),
            (
                (now - timedelta(days=3, hours=2)).isoformat(),
                "Sudden fatigue, temporal headache, brief staring episode",
                1.5,
                "High work stress, skipped lunch",
                5,
                "Evening medication taken at 21:00",
                "Caregiver notified via diary note; hydrated afterwards.",
                "High",
            ),
            (
                (now - timedelta(days=1, hours=6)).isoformat(),
                "Mild tension headache",
                10.0,
                "Prolonged screen time",
                7,
                "Regular schedule maintained",
                "Resolved after break and hydration.",
                "Mild",
            ),
        ]
        for occ, sym, dur, trig, sq, med, obs, sev in diary_rows:
            conn.execute(
                """
                INSERT INTO symptom_diary
                (user_id, occurred_at, symptoms, duration_minutes, triggers, sleep_quality, medication_notes, observations, severity, is_demo, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (patient_id, occ, sym, dur, trig, sq, med, obs, sev, occ),
            )

        # 6. Seed Alerts & Caregiver Messages
        conn.execute(
            """
            INSERT INTO alerts
            (patient_id, alert_type, severity, title, message, status, delivery_note, is_demo, created_at)
            VALUES (?, 'eeg_unusual_pattern', 'warning', 'Demo Alert: Unusual EEG Pattern Flagged',
                    'Sample EEG analysis detected a 3 Hz spike-and-wave burst pattern (confidence > 90%). Logged for caregiver review.',
                    'active', 'In-app caregiver dashboard alert logged (external SMS/email not configured).', 1, ?)
            """,
            (patient_id, (now - timedelta(days=1)).isoformat()),
        )

        msgs = [
            (patient_id, patient_id, "patient", "Aarav Mehta (Demo Patient)", "Hi Dr. Nair, I logged yesterday's sample spike-and-wave scan and noted mild fatigue after poor sleep.", (now - timedelta(hours=18)).isoformat()),
            (patient_id, caregiver_id, "caregiver", "Dr. Priya Nair (Demo Caregiver)", "Thanks Aarav — I reviewed your stress trend and diary notes. Let's prioritize 7.5+ hours of sleep tonight and share the PDF summary at your next checkup.", (now - timedelta(hours=12)).isoformat()),
        ]
        conn.executemany(
            """
            INSERT INTO caregiver_messages (patient_id, sender_id, sender_role, sender_name, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            msgs,
        )

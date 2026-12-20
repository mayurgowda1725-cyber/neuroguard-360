"""
NeuroGuard 360 - FastAPI Backend Application.

Connects React frontend, SQLite persistence, DSP/ML EEG analysis pipeline,
Neurological Stress Monitor, Seizure & Symptom Diary, Emergency & Caregiver
Alerts, Caregiver Messaging, and PDF Health Report Generator.
"""

from __future__ import annotations

import csv
import io
import json
from collections import Counter, defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from backend.auth import (
    assert_can_access_patient,
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from backend.database import get_conn, init_db
from backend.pdf_report import build_health_report_pdf
from backend.seed_data import SAMPLE_CATALOG, SAMPLE_DIR, compute_stress_index, seed_initial_data
from ml.inference import load_model_bundle, run_eeg_analysis
from ml.signal_processor import FEATURE_NAMES, generate_synthetic_eeg


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    load_model_bundle()
    seed_initial_data()
    yield


app = FastAPI(
    title="NeuroGuard 360 API",
    description="AI-Based Early Detection of Neurological Stress and Seizure-Related Risk Patterns (Research & Educational Prototype)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=6, max_length=128)
    role: Literal["patient", "caregiver"] = "patient"
    age: Optional[int] = Field(default=None, ge=1, le=120)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        val = v.strip().lower()
        if "@" not in val or "." not in val.split("@")[-1]:
            raise ValueError("Please enter a valid email address.")
        return val


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    age: Optional[int] = Field(default=None, ge=1, le=120)
    notes: str = Field(default="", max_length=1000)


class SimulateEEGRequest(BaseModel):
    profile: Literal["normal_resting", "stress_beta", "unusual_spike_wave", "short_insufficient"] = "normal_resting"
    duration_sec: float = Field(default=8.0, ge=0.5, le=20.0)
    sampling_rate_hz: float = Field(default=256.0, ge=64.0, le=1024.0)
    channels: int = Field(default=4, ge=1, le=8)
    save_to_history: bool = True
    patient_id: Optional[int] = None


class SampleEEGRequest(BaseModel):
    sample_id: str
    save_to_history: bool = True
    patient_id: Optional[int] = None


class PhysLogRequest(BaseModel):
    recorded_at: Optional[str] = None
    heart_rate_bpm: float = Field(ge=30.0, le=220.0)
    hrv_ms: Optional[float] = Field(default=None, ge=5.0, le=250.0)
    sleep_hours: float = Field(ge=0.0, le=24.0)
    activity_minutes: float = Field(ge=0.0, le=1440.0)
    reported_stress: int = Field(ge=1, le=10)
    notes: str = Field(default="", max_length=500)
    patient_id: Optional[int] = None


class DiaryEntryRequest(BaseModel):
    occurred_at: str = Field(min_length=10, max_length=40)
    symptoms: str = Field(min_length=2, max_length=500)
    duration_minutes: float = Field(ge=0.0, le=1440.0)
    triggers: str = Field(default="", max_length=400)
    sleep_quality: int = Field(ge=1, le=10)
    medication_notes: str = Field(default="", max_length=400)
    observations: str = Field(default="", max_length=1000)
    severity: Literal["Mild", "Moderate", "High"] = "Mild"
    patient_id: Optional[int] = None


class ContactRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    relationship: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=5, max_length=40)
    email: str = Field(default="", max_length=120)
    priority: int = Field(default=1, ge=1, le=10)


class CaregiverLinkRequest(BaseModel):
    caregiver_email: str
    relationship: str = Field(default="Authorized Caregiver", min_length=2, max_length=80)


class EmergencyAlertRequest(BaseModel):
    message: str = Field(default="Patient requested immediate assistance via NeuroGuard 360 SOS.", min_length=3, max_length=500)


class AlertStatusUpdateRequest(BaseModel):
    status: Literal["active", "acknowledged", "resolved"]


class CaregiverMessageRequest(BaseModel):
    patient_id: Optional[int] = None
    message: str = Field(min_length=1, max_length=1000)


class AdminUserUpdateRequest(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[Literal["patient", "caregiver", "admin"]] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _resolve_target_patient_id(current_user: Dict[str, Any], requested_patient_id: Optional[int]) -> int:
    if requested_patient_id is None:
        if current_user["role"] == "patient":
            return int(current_user["id"])
        # For caregiver or admin without explicit patient_id, pick first authorized patient
        with get_conn() as conn:
            if current_user["role"] == "caregiver":
                row = conn.execute(
                    "SELECT patient_id FROM caregiver_links WHERE caregiver_id = ? ORDER BY id ASC LIMIT 1",
                    (current_user["id"],),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT id AS patient_id FROM users WHERE role = 'patient' ORDER BY id ASC LIMIT 1"
                ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="No accessible patient profile found.")
        return int(row["patient_id"])

    assert_can_access_patient(current_user, requested_patient_id)
    return int(requested_patient_id)


def _compute_patient_eeg_baseline(conn, patient_id: int) -> Optional[Dict[str, float]]:
    rows = conn.execute(
        """
        SELECT features_json FROM eeg_analyses
        WHERE user_id = ? AND prediction_category = 'No unusual pattern identified'
        ORDER BY created_at DESC LIMIT 10
        """,
        (patient_id,),
    ).fetchall()
    if not rows:
        return None
    parsed = [json.loads(r["features_json"]) for r in rows]
    baseline: Dict[str, float] = {}
    for fname in FEATURE_NAMES:
        vals = [float(p[fname]) for p in parsed if fname in p]
        if vals:
            baseline[fname] = round(sum(vals) / len(vals), 4)
    return baseline


def _serialize_eeg_row(row, include_waveforms: bool = False) -> Dict[str, Any]:
    data = {
        "id": row["id"],
        "user_id": row["user_id"],
        "source_label": row["source_label"],
        "is_simulated": bool(row["is_simulated"]),
        "is_demo": bool(row["is_demo"]),
        "sampling_rate_hz": row["sampling_rate_hz"],
        "duration_sec": row["duration_sec"],
        "channel_names": json.loads(row["channels_json"]),
        "prediction_category": row["prediction_category"],
        "confidence": row["confidence"],
        "unusual_probability": row["unusual_probability"],
        "features": json.loads(row["features_json"]),
        "feature_explanations": json.loads(row["explanations_json"]),
        "baseline_comparison": json.loads(row["baseline_json"]),
        "plain_language_explanation": row["plain_explanation"],
        "suggested_next_steps": json.loads(row["next_steps_json"]),
        "created_at": row["created_at"],
    }
    if include_waveforms:
        data["channels"] = json.loads(row["waveform_preview_json"])
    return data


def _save_eeg_record(
    patient_id: int,
    analysis: Dict[str, Any],
    is_demo: bool = False,
) -> int:
    now_iso = datetime.now(timezone.utc).isoformat()
    compact_channels = {
        ch: analysis["channels"][ch] for ch in analysis["channel_names"][:4] if ch in analysis["channels"]
    }
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO eeg_analyses
            (user_id, source_label, is_simulated, is_demo, sampling_rate_hz, duration_sec,
             channels_json, prediction_category, confidence, unusual_probability,
             features_json, explanations_json, baseline_json, plain_explanation,
             next_steps_json, waveform_preview_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                patient_id,
                analysis["source_label"],
                1 if analysis["is_simulated"] else 0,
                1 if is_demo else 0,
                analysis["sampling_rate_hz"],
                analysis["duration_sec"],
                json.dumps(analysis["channel_names"]),
                analysis["prediction_category"],
                analysis["confidence"],
                analysis["unusual_probability"],
                json.dumps(analysis["aggregated_features"]),
                json.dumps(analysis["feature_explanations"]),
                json.dumps(analysis["baseline_comparison"]),
                analysis["plain_language_explanation"],
                json.dumps(analysis["suggested_next_steps"]),
                json.dumps(compact_channels),
                now_iso,
            ),
        )
        analysis_id = int(cur.lastrowid)

        if analysis["prediction_category"] == "Unusual pattern requiring attention":
            conn.execute(
                """
                INSERT INTO alerts
                (patient_id, alert_type, severity, title, message, status, delivery_note, is_demo, created_at)
                VALUES (?, 'eeg_unusual_pattern', 'warning', ?, ?, 'active', ?, ?, ?)
                """,
                (
                    patient_id,
                    f"Unusual EEG Pattern Flagged ({analysis['source_label']})",
                    f"Analysis #{analysis_id} identified an unusual pattern ({analysis['confidence']:.1f}% confidence). Review waveform features and symptom context.",
                    "In-app caregiver dashboard alert logged (external SMS/email not configured).",
                    1 if is_demo else 0,
                    now_iso,
                ),
            )
    return analysis_id


def _build_patient_summary(conn, patient_id: int) -> Dict[str, Any]:
    eeg_rows = conn.execute(
        "SELECT id, prediction_category, confidence, features_json, is_simulated, is_demo, source_label, created_at FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC",
        (patient_id,),
    ).fetchall()
    phys_rows = conn.execute(
        "SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC",
        (patient_id,),
    ).fetchall()
    diary_count = conn.execute(
        "SELECT COUNT(*) FROM symptom_diary WHERE user_id = ?",
        (patient_id,),
    ).fetchone()[0]
    active_alerts = conn.execute(
        "SELECT COUNT(*) FROM alerts WHERE patient_id = ? AND status = 'active'",
        (patient_id,),
    ).fetchone()[0]

    unusual_count = sum(1 for r in eeg_rows if r["prediction_category"] == "Unusual pattern requiring attention")
    latest_phys = dict(phys_rows[0]) if phys_rows else None
    avg_stress = round(sum(r["stress_index"] for r in phys_rows) / len(phys_rows), 1) if phys_rows else None
    avg_sleep = round(sum(r["sleep_hours"] for r in phys_rows) / len(phys_rows), 2) if phys_rows else None
    avg_hr = round(sum(r["heart_rate_bpm"] for r in phys_rows) / len(phys_rows), 1) if phys_rows else None
    hrv_vals = [r["hrv_ms"] for r in phys_rows if r["hrv_ms"] is not None]
    avg_hrv = round(sum(hrv_vals) / len(hrv_vals), 1) if hrv_vals else None

    return {
        "total_eeg_analyses": len(eeg_rows),
        "unusual_eeg_count": unusual_count,
        "total_phys_logs": len(phys_rows),
        "latest_stress_index": latest_phys["stress_index"] if latest_phys else None,
        "latest_heart_rate": latest_phys["heart_rate_bpm"] if latest_phys else None,
        "latest_hrv_ms": latest_phys["hrv_ms"] if latest_phys else None,
        "latest_sleep_hours": latest_phys["sleep_hours"] if latest_phys else None,
        "latest_activity_minutes": latest_phys["activity_minutes"] if latest_phys else None,
        "latest_reported_stress": latest_phys["reported_stress"] if latest_phys else None,
        "avg_stress_index": avg_stress,
        "avg_sleep_hours": avg_sleep,
        "avg_heart_rate": avg_hr,
        "avg_hrv_ms": avg_hrv,
        "total_diary_entries": int(diary_count),
        "active_alerts": int(active_alerts),
    }


# ---------------------------------------------------------------------------
# Health & Model Metadata
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check():
    _, metadata = load_model_bundle()
    return {
        "status": "ok",
        "application": "NeuroGuard 360",
        "disclaimer": (
            "Research and educational prototype only. NOT a medical diagnostic device. "
            "Cannot diagnose, confirm, or predict seizures."
        ),
        "model": {
            "name": metadata["model_name"],
            "algorithm": metadata["algorithm"],
            "cv_metrics": metadata["cv_metrics"],
            "provenance_and_limitations": metadata["provenance_and_limitations"],
        },
    }


# ---------------------------------------------------------------------------
# Auth & User Profile
# ---------------------------------------------------------------------------


@app.post("/api/auth/register")
def register_user(req: RegisterRequest):
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (req.email,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        cur = conn.execute(
            """
            INSERT INTO users (email, full_name, password_hash, role, age, notes, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, '', 1, ?)
            """,
            (req.email, req.full_name.strip(), hash_password(req.password), req.role, req.age, now_iso),
        )
        user_id = int(cur.lastrowid)
        user = dict(
            conn.execute(
                "SELECT id, email, full_name, role, age, notes, is_active, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        )
    token = create_access_token(user["id"], user["email"], user["role"])
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/api/auth/login")
def login_user(req: LoginRequest):
    email = req.email.strip().lower()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is None or not verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not row["is_active"]:
        raise HTTPException(status_code=403, detail="This account has been deactivated by an administrator.")
    user = {
        "id": row["id"],
        "email": row["email"],
        "full_name": row["full_name"],
        "role": row["role"],
        "age": row["age"],
        "notes": row["notes"],
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
    }
    token = create_access_token(user["id"], user["email"], user["role"])
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.get("/api/auth/me")
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)):
    return {"user": current_user}


@app.put("/api/auth/profile")
def update_profile(req: ProfileUpdateRequest, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET full_name = ?, age = ?, notes = ? WHERE id = ?",
            (req.full_name.strip(), req.age, req.notes.strip(), current_user["id"]),
        )
        updated = dict(
            conn.execute(
                "SELECT id, email, full_name, role, age, notes, is_active, created_at FROM users WHERE id = ?",
                (current_user["id"],),
            ).fetchone()
        )
    return {"user": updated}


# ---------------------------------------------------------------------------
# Role Dashboards
# ---------------------------------------------------------------------------


@app.get("/api/dashboard/patient")
def patient_dashboard(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        patient_row = conn.execute(
            "SELECT id, email, full_name, role, age, notes, created_at FROM users WHERE id = ?",
            (target_id,),
        ).fetchone()
        if patient_row is None:
            raise HTTPException(status_code=404, detail="Patient not found.")

        summary = _build_patient_summary(conn, target_id)
        baseline = _compute_patient_eeg_baseline(conn, target_id)

        eeg_rows = conn.execute(
            "SELECT * FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC LIMIT 8",
            (target_id,),
        ).fetchall()
        phys_rows = conn.execute(
            "SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 14",
            (target_id,),
        ).fetchall()
        alert_rows = conn.execute(
            "SELECT * FROM alerts WHERE patient_id = ? ORDER BY created_at DESC LIMIT 8",
            (target_id,),
        ).fetchall()
        diary_rows = conn.execute(
            "SELECT * FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 5",
            (target_id,),
        ).fetchall()

    recent_eeg = [_serialize_eeg_row(r, include_waveforms=(i == 0)) for i, r in enumerate(eeg_rows)]
    phys_list = [dict(r) for r in reversed(phys_rows)]

    return {
        "patient": dict(patient_row),
        "summary": summary,
        "personalized_baseline": baseline,
        "recent_eeg": recent_eeg,
        "physiological_trend": phys_list,
        "recent_alerts": [dict(r) for r in alert_rows],
        "recent_diary": [dict(r) for r in diary_rows],
        "disclaimer": (
            "Measurements and AI signal metrics are for research & educational monitoring only, "
            "not medical diagnosis."
        ),
    }


@app.get("/api/dashboard/caregiver")
def caregiver_dashboard(current_user: Dict[str, Any] = Depends(require_roles(["caregiver", "admin"]))):
    with get_conn() as conn:
        if current_user["role"] == "admin":
            patient_rows = conn.execute(
                "SELECT id, email, full_name, age, notes, created_at FROM users WHERE role = 'patient' ORDER BY id ASC"
            ).fetchall()
        else:
            patient_rows = conn.execute(
                """
                SELECT u.id, u.email, u.full_name, u.age, u.notes, u.created_at, cl.relationship
                FROM caregiver_links cl
                JOIN users u ON u.id = cl.patient_id
                WHERE cl.caregiver_id = ?
                ORDER BY cl.id ASC
                """,
                (current_user["id"],),
            ).fetchall()

        patients_payload = []
        for p in patient_rows:
            pid = p["id"]
            summary = _build_patient_summary(conn, pid)
            alerts = [
                dict(a)
                for a in conn.execute(
                    "SELECT * FROM alerts WHERE patient_id = ? ORDER BY created_at DESC LIMIT 10",
                    (pid,),
                ).fetchall()
            ]
            latest_eeg_row = conn.execute(
                "SELECT * FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
                (pid,),
            ).fetchone()
            recent_phys = [
                dict(r)
                for r in reversed(
                    conn.execute(
                        "SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 10",
                        (pid,),
                    ).fetchall()
                )
            ]
            recent_diary = [
                dict(d)
                for d in conn.execute(
                    "SELECT * FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 5",
                    (pid,),
                ).fetchall()
            ]
            messages = [
                dict(m)
                for m in conn.execute(
                    "SELECT * FROM caregiver_messages WHERE patient_id = ? ORDER BY created_at ASC LIMIT 40",
                    (pid,),
                ).fetchall()
            ]
            patients_payload.append(
                {
                    "patient": dict(p),
                    "summary": summary,
                    "alerts": alerts,
                    "latest_eeg": _serialize_eeg_row(latest_eeg_row, include_waveforms=True) if latest_eeg_row else None,
                    "physiological_trend": recent_phys,
                    "recent_diary": recent_diary,
                    "messages": messages,
                }
            )

    return {"authorized_patients": patients_payload}


@app.get("/api/dashboard/admin")
def admin_dashboard(current_user: Dict[str, Any] = Depends(require_roles(["admin"]))):
    _, metadata = load_model_bundle()
    with get_conn() as conn:
        users = [
            dict(r)
            for r in conn.execute(
                "SELECT id, email, full_name, role, age, is_active, created_at FROM users ORDER BY id ASC"
            ).fetchall()
        ]
        role_counts = Counter(u["role"] for u in users)
        total_eeg = conn.execute("SELECT COUNT(*) FROM eeg_analyses").fetchone()[0]
        unusual_eeg = conn.execute(
            "SELECT COUNT(*) FROM eeg_analyses WHERE prediction_category = 'Unusual pattern requiring attention'"
        ).fetchone()[0]
        total_phys = conn.execute("SELECT COUNT(*) FROM physiological_logs").fetchone()[0]
        total_diary = conn.execute("SELECT COUNT(*) FROM symptom_diary").fetchone()[0]
        active_alerts = conn.execute("SELECT COUNT(*) FROM alerts WHERE status = 'active'").fetchone()[0]
        recent_alerts = [
            dict(a)
            for a in conn.execute(
                """
                SELECT a.*, u.full_name AS patient_name, u.email AS patient_email
                FROM alerts a
                JOIN users u ON u.id = a.patient_id
                ORDER BY a.created_at DESC LIMIT 15
                """
            ).fetchall()
        ]
        recent_analyses = [
            dict(e)
            for e in conn.execute(
                """
                SELECT e.id, e.source_label, e.prediction_category, e.confidence, e.is_simulated, e.created_at,
                       u.full_name AS patient_name
                FROM eeg_analyses e
                JOIN users u ON u.id = e.user_id
                ORDER BY e.created_at DESC LIMIT 15
                """
            ).fetchall()
        ]

    return {
        "metrics": {
            "total_users": len(users),
            "patients": role_counts.get("patient", 0),
            "caregivers": role_counts.get("caregiver", 0),
            "admins": role_counts.get("admin", 0),
            "total_eeg_analyses": int(total_eeg),
            "unusual_eeg_count": int(unusual_eeg),
            "total_phys_logs": int(total_phys),
            "total_diary_entries": int(total_diary),
            "active_alerts": int(active_alerts),
        },
        "users": users,
        "recent_alerts": recent_alerts,
        "recent_analyses": recent_analyses,
        "model_metadata": metadata,
        "sample_catalog": SAMPLE_CATALOG,
    }


@app.patch("/api/admin/users/{user_id}")
def admin_update_user(
    user_id: int,
    req: AdminUserUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_roles(["admin"])),
):
    if user_id == current_user["id"] and req.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own admin account.")
    with get_conn() as conn:
        row = conn.execute("SELECT id, role, is_active FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="User not found.")
        new_active = int(req.is_active) if req.is_active is not None else row["is_active"]
        new_role = req.role if req.role is not None else row["role"]
        conn.execute(
            "UPDATE users SET is_active = ?, role = ? WHERE id = ?",
            (new_active, new_role, user_id),
        )
        updated = dict(
            conn.execute(
                "SELECT id, email, full_name, role, age, is_active, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        )
    return {"user": updated}


# ---------------------------------------------------------------------------
# EEG Signal Analysis & Comparison
# ---------------------------------------------------------------------------


@app.get("/api/eeg/samples")
def list_eeg_samples(current_user: Dict[str, Any] = Depends(get_current_user)):
    return {"samples": SAMPLE_CATALOG}


@app.get("/api/eeg/samples/{sample_id}/csv")
def download_sample_csv(sample_id: str):
    match = next((s for s in SAMPLE_CATALOG if s["id"] == sample_id), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Sample dataset not found.")
    fpath = SAMPLE_DIR / match["filename"]
    if not fpath.exists():
        raise HTTPException(status_code=404, detail="Sample CSV file missing on disk.")
    return Response(
        content=fpath.read_bytes(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{match["filename"]}"'},
    )


@app.post("/api/eeg/analyze-upload")
async def analyze_uploaded_eeg(
    file: UploadFile = File(...),
    sampling_rate_hz: Optional[float] = Form(default=None),
    notch_hz: float = Form(default=50.0),
    patient_id: Optional[int] = Form(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv EEG file.")
    raw_bytes = await file.read()
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")
    if len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Uploaded CSV exceeds 10 MB limit.")

    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        baseline = _compute_patient_eeg_baseline(conn, target_id)

    try:
        analysis = run_eeg_analysis(
            csv_bytes=raw_bytes,
            sampling_rate_hz=sampling_rate_hz,
            notch_hz=notch_hz,
            historical_baseline=baseline,
            is_simulated=False,
            source_label=file.filename,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    analysis_id = _save_eeg_record(target_id, analysis, is_demo=False)
    return {"analysis_id": analysis_id, "analysis": analysis}


@app.post("/api/eeg/analyze-sample")
def analyze_sample_eeg(
    req: SampleEEGRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    match = next((s for s in SAMPLE_CATALOG if s["id"] == req.sample_id), None)
    if match is None:
        raise HTTPException(status_code=404, detail="Sample dataset not found.")
    fpath = SAMPLE_DIR / match["filename"]
    csv_bytes = fpath.read_bytes()

    target_id = _resolve_target_patient_id(current_user, req.patient_id)
    with get_conn() as conn:
        baseline = _compute_patient_eeg_baseline(conn, target_id)

    analysis = run_eeg_analysis(
        csv_bytes=csv_bytes,
        sampling_rate_hz=match["sampling_rate_hz"],
        historical_baseline=baseline,
        is_simulated=True,
        source_label=match["name"],
    )
    analysis_id = _save_eeg_record(target_id, analysis, is_demo=True) if req.save_to_history else None
    return {"analysis_id": analysis_id, "analysis": analysis}


@app.post("/api/eeg/simulate")
def simulate_and_analyze_eeg(
    req: SimulateEEGRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    csv_bytes, sim_meta = generate_synthetic_eeg(
        profile=req.profile,
        duration_sec=req.duration_sec,
        fs=req.sampling_rate_hz,
        channels=req.channels,
    )
    target_id = _resolve_target_patient_id(current_user, req.patient_id)
    with get_conn() as conn:
        baseline = _compute_patient_eeg_baseline(conn, target_id)

    analysis = run_eeg_analysis(
        csv_bytes=csv_bytes,
        sampling_rate_hz=req.sampling_rate_hz,
        historical_baseline=baseline,
        is_simulated=True,
        source_label=f"Simulated Signal ({req.profile})",
    )
    analysis_id = _save_eeg_record(target_id, analysis, is_demo=False) if req.save_to_history else None
    return {"analysis_id": analysis_id, "simulation_meta": sim_meta, "analysis": analysis}


@app.get("/api/eeg/history")
def get_eeg_history(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (target_id,),
        ).fetchall()
    return {"analyses": [_serialize_eeg_row(r, include_waveforms=False) for r in rows]}


@app.get("/api/eeg/compare")
def compare_eeg_analyses(
    id1: int = Query(...),
    id2: int = Query(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    with get_conn() as conn:
        r1 = conn.execute("SELECT * FROM eeg_analyses WHERE id = ?", (id1,)).fetchone()
        r2 = conn.execute("SELECT * FROM eeg_analyses WHERE id = ?", (id2,)).fetchone()
    if r1 is None or r2 is None:
        raise HTTPException(status_code=404, detail="One or both EEG analyses could not be found.")
    assert_can_access_patient(current_user, r1["user_id"])
    assert_can_access_patient(current_user, r2["user_id"])

    a1 = _serialize_eeg_row(r1, include_waveforms=True)
    a2 = _serialize_eeg_row(r2, include_waveforms=True)

    feature_deltas = []
    for fname in FEATURE_NAMES:
        v1 = float(a1["features"].get(fname, 0.0))
        v2 = float(a2["features"].get(fname, 0.0))
        pct = ((v2 - v1) / max(abs(v1), 1e-4)) * 100.0
        feature_deltas.append(
            {
                "feature": fname,
                "first_value": round(v1, 4),
                "second_value": round(v2, 4),
                "difference": round(v2 - v1, 4),
                "pct_change": round(pct, 1),
            }
        )

    return {"first": a1, "second": a2, "feature_deltas": feature_deltas}


@app.get("/api/eeg/{analysis_id}")
def get_eeg_detail(analysis_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM eeg_analyses WHERE id = ?", (analysis_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="EEG analysis record not found.")
    assert_can_access_patient(current_user, row["user_id"])
    return {"analysis": _serialize_eeg_row(row, include_waveforms=True)}


@app.delete("/api/eeg/{analysis_id}")
def delete_eeg_analysis(analysis_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute("SELECT id, user_id FROM eeg_analyses WHERE id = ?", (analysis_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="EEG analysis record not found.")
        assert_can_access_patient(current_user, row["user_id"])
        conn.execute("DELETE FROM eeg_analyses WHERE id = ?", (analysis_id,))
    return {"deleted": True, "id": analysis_id}


# ---------------------------------------------------------------------------
# Neurological Stress Monitor (Physiological Signals)
# ---------------------------------------------------------------------------


@app.get("/api/stress/logs")
def list_stress_logs(
    patient_id: Optional[int] = Query(default=None),
    range_view: Literal["daily", "weekly", "monthly"] = Query(default="daily", alias="range"),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at ASC",
            (target_id,),
        ).fetchall()

    logs = [dict(r) for r in rows]

    # Aggregate series by daily / weekly / monthly bucket
    buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for item in logs:
        date_str = str(item["recorded_at"])[:10]
        try:
            dt = datetime.fromisoformat(date_str)
        except ValueError:
            dt = datetime.now(timezone.utc)
        if range_view == "daily":
            key = dt.strftime("%Y-%m-%d")
        elif range_view == "weekly":
            iso_year, iso_week, _ = dt.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
        else:
            key = dt.strftime("%Y-%m")
        buckets[key].append(item)

    series = []
    for bucket_label, items in buckets.items():
        hrv_vals = [x["hrv_ms"] for x in items if x["hrv_ms"] is not None]
        series.append(
            {
                "label": bucket_label,
                "count": len(items),
                "heart_rate_bpm": round(sum(x["heart_rate_bpm"] for x in items) / len(items), 1),
                "hrv_ms": round(sum(hrv_vals) / len(hrv_vals), 1) if hrv_vals else None,
                "sleep_hours": round(sum(x["sleep_hours"] for x in items) / len(items), 2),
                "activity_minutes": round(sum(x["activity_minutes"] for x in items) / len(items), 1),
                "reported_stress": round(sum(x["reported_stress"] for x in items) / len(items), 1),
                "stress_index": round(sum(x["stress_index"] for x in items) / len(items), 1),
            }
        )

    return {
        "logs": list(reversed(logs)),
        "chart_series": series,
        "range": range_view,
        "disclaimer": (
            "Physiological measurements (HR, HRV, sleep, activity, self-reported stress) provide "
            "wellness context only and cannot alone diagnose neurological stress or seizures."
        ),
    }


@app.post("/api/stress/logs")
def create_stress_log(req: PhysLogRequest, current_user: Dict[str, Any] = Depends(get_current_user)):
    target_id = _resolve_target_patient_id(current_user, req.patient_id)
    now_iso = datetime.now(timezone.utc).isoformat()
    recorded_at = req.recorded_at.strip() if req.recorded_at else now_iso
    stress_index = compute_stress_index(
        req.heart_rate_bpm,
        req.hrv_ms,
        req.sleep_hours,
        req.activity_minutes,
        req.reported_stress,
    )
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO physiological_logs
            (user_id, recorded_at, heart_rate_bpm, hrv_ms, sleep_hours, activity_minutes,
             reported_stress, stress_index, notes, is_demo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                target_id,
                recorded_at,
                req.heart_rate_bpm,
                req.hrv_ms,
                req.sleep_hours,
                req.activity_minutes,
                req.reported_stress,
                stress_index,
                req.notes.strip(),
                now_iso,
            ),
        )
        new_id = int(cur.lastrowid)
        if stress_index >= 75.0:
            conn.execute(
                """
                INSERT INTO alerts
                (patient_id, alert_type, severity, title, message, status, delivery_note, is_demo, created_at)
                VALUES (?, 'stress_elevated', 'warning', 'Elevated Neurological Stress Index Logged', ?, 'active', ?, 0, ?)
                """,
                (
                    target_id,
                    f"Composite physiological stress index reached {stress_index}/100 (HR {req.heart_rate_bpm} bpm, Sleep {req.sleep_hours}h).",
                    "In-app caregiver dashboard alert logged (external SMS/email not configured).",
                    now_iso,
                ),
            )
        row = dict(conn.execute("SELECT * FROM physiological_logs WHERE id = ?", (new_id,)).fetchone())
    return {"log": row}


@app.delete("/api/stress/logs/{log_id}")
def delete_stress_log(log_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute("SELECT id, user_id FROM physiological_logs WHERE id = ?", (log_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Physiological log not found.")
        assert_can_access_patient(current_user, row["user_id"])
        conn.execute("DELETE FROM physiological_logs WHERE id = ?", (log_id,))
    return {"deleted": True, "id": log_id}


# ---------------------------------------------------------------------------
# Seizure & Symptom Diary
# ---------------------------------------------------------------------------


@app.get("/api/diary")
def list_diary_entries(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC",
            (target_id,),
        ).fetchall()
    entries = [dict(r) for r in rows]

    trigger_counter: Counter[str] = Counter()
    severity_counter: Counter[str] = Counter()
    for e in entries:
        severity_counter[e["severity"]] += 1
        for trig in [t.strip() for t in (e["triggers"] or "").split(",") if t.strip()]:
            trigger_counter[trig] += 1

    summary = {
        "total_entries": len(entries),
        "avg_duration_minutes": round(sum(e["duration_minutes"] for e in entries) / len(entries), 1) if entries else 0.0,
        "avg_sleep_quality": round(sum(e["sleep_quality"] for e in entries) / len(entries), 1) if entries else 0.0,
        "severity_counts": dict(severity_counter),
        "top_triggers": [{"trigger": k, "count": v} for k, v in trigger_counter.most_common(5)],
    }
    return {"entries": entries, "summary": summary}


@app.post("/api/diary")
def create_diary_entry(req: DiaryEntryRequest, current_user: Dict[str, Any] = Depends(get_current_user)):
    target_id = _resolve_target_patient_id(current_user, req.patient_id)
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO symptom_diary
            (user_id, occurred_at, symptoms, duration_minutes, triggers, sleep_quality,
             medication_notes, observations, severity, is_demo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                target_id,
                req.occurred_at.strip(),
                req.symptoms.strip(),
                req.duration_minutes,
                req.triggers.strip(),
                req.sleep_quality,
                req.medication_notes.strip(),
                req.observations.strip(),
                req.severity,
                now_iso,
            ),
        )
        row = dict(conn.execute("SELECT * FROM symptom_diary WHERE id = ?", (cur.lastrowid,)).fetchone())
    return {"entry": row}


@app.put("/api/diary/{entry_id}")
def update_diary_entry(
    entry_id: int,
    req: DiaryEntryRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    with get_conn() as conn:
        existing = conn.execute("SELECT id, user_id FROM symptom_diary WHERE id = ?", (entry_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Diary entry not found.")
        assert_can_access_patient(current_user, existing["user_id"])
        conn.execute(
            """
            UPDATE symptom_diary
            SET occurred_at = ?, symptoms = ?, duration_minutes = ?, triggers = ?,
                sleep_quality = ?, medication_notes = ?, observations = ?, severity = ?
            WHERE id = ?
            """,
            (
                req.occurred_at.strip(),
                req.symptoms.strip(),
                req.duration_minutes,
                req.triggers.strip(),
                req.sleep_quality,
                req.medication_notes.strip(),
                req.observations.strip(),
                req.severity,
                entry_id,
            ),
        )
        row = dict(conn.execute("SELECT * FROM symptom_diary WHERE id = ?", (entry_id,)).fetchone())
    return {"entry": row}


@app.delete("/api/diary/{entry_id}")
def delete_diary_entry(entry_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        existing = conn.execute("SELECT id, user_id FROM symptom_diary WHERE id = ?", (entry_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Diary entry not found.")
        assert_can_access_patient(current_user, existing["user_id"])
        conn.execute("DELETE FROM symptom_diary WHERE id = ?", (entry_id,))
    return {"deleted": True, "id": entry_id}


# ---------------------------------------------------------------------------
# Emergency Contacts, Caregiver Authorization, Alerts & Messaging
# ---------------------------------------------------------------------------


@app.get("/api/contacts")
def list_contacts(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM emergency_contacts WHERE user_id = ? ORDER BY priority ASC, id ASC",
            (target_id,),
        ).fetchall()
    return {"contacts": [dict(r) for r in rows]}


@app.post("/api/contacts")
def add_contact(req: ContactRequest, current_user: Dict[str, Any] = Depends(get_current_user)):
    target_id = _resolve_target_patient_id(current_user, None)
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO emergency_contacts (user_id, name, relationship, phone, email, priority, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (target_id, req.name.strip(), req.relationship.strip(), req.phone.strip(), req.email.strip(), req.priority, now_iso),
        )
        row = dict(conn.execute("SELECT * FROM emergency_contacts WHERE id = ?", (cur.lastrowid,)).fetchone())
    return {"contact": row}


@app.delete("/api/contacts/{contact_id}")
def delete_contact(contact_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute("SELECT id, user_id FROM emergency_contacts WHERE id = ?", (contact_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Emergency contact not found.")
        assert_can_access_patient(current_user, row["user_id"])
        conn.execute("DELETE FROM emergency_contacts WHERE id = ?", (contact_id,))
    return {"deleted": True, "id": contact_id}


@app.get("/api/caregivers/links")
def list_caregiver_links(current_user: Dict[str, Any] = Depends(get_current_user)):
    target_id = _resolve_target_patient_id(current_user, None)
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT cl.id, cl.patient_id, cl.caregiver_id, cl.relationship, cl.created_at,
                   u.full_name AS caregiver_name, u.email AS caregiver_email
            FROM caregiver_links cl
            JOIN users u ON u.id = cl.caregiver_id
            WHERE cl.patient_id = ?
            ORDER BY cl.id ASC
            """,
            (target_id,),
        ).fetchall()
    return {"links": [dict(r) for r in rows]}


@app.post("/api/caregivers/link")
def link_caregiver(req: CaregiverLinkRequest, current_user: Dict[str, Any] = Depends(require_roles(["patient", "admin"]))):
    patient_id = current_user["id"] if current_user["role"] == "patient" else _resolve_target_patient_id(current_user, None)
    caregiver_email = req.caregiver_email.strip().lower()
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cg = conn.execute(
            "SELECT id, full_name, email, role FROM users WHERE email = ? AND role = 'caregiver'",
            (caregiver_email,),
        ).fetchone()
        if cg is None:
            raise HTTPException(
                status_code=404,
                detail="No registered caregiver account found with that email.",
            )
        existing = conn.execute(
            "SELECT id FROM caregiver_links WHERE patient_id = ? AND caregiver_id = ?",
            (patient_id, cg["id"]),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="This caregiver is already authorized.")
        cur = conn.execute(
            """
            INSERT INTO caregiver_links (patient_id, caregiver_id, relationship, can_view_eeg, can_view_diary, created_at)
            VALUES (?, ?, ?, 1, 1, ?)
            """,
            (patient_id, cg["id"], req.relationship.strip(), now_iso),
        )
        link_row = dict(
            conn.execute(
                """
                SELECT cl.id, cl.patient_id, cl.caregiver_id, cl.relationship, cl.created_at,
                       u.full_name AS caregiver_name, u.email AS caregiver_email
                FROM caregiver_links cl
                JOIN users u ON u.id = cl.caregiver_id
                WHERE cl.id = ?
                """,
                (cur.lastrowid,),
            ).fetchone()
        )
    return {"link": link_row}


@app.delete("/api/caregivers/links/{link_id}")
def unlink_caregiver(link_id: int, current_user: Dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn:
        row = conn.execute("SELECT id, patient_id FROM caregiver_links WHERE id = ?", (link_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Caregiver link not found.")
        assert_can_access_patient(current_user, row["patient_id"])
        conn.execute("DELETE FROM caregiver_links WHERE id = ?", (link_id,))
    return {"deleted": True, "id": link_id}


@app.get("/api/alerts")
def list_alerts(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM alerts WHERE patient_id = ? ORDER BY created_at DESC",
            (target_id,),
        ).fetchall()
    return {"alerts": [dict(r) for r in rows]}


@app.post("/api/alerts/emergency")
def trigger_emergency_alert(
    req: EmergencyAlertRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, None)
    now_iso = datetime.now(timezone.utc).isoformat()
    delivery_note = (
        "Recorded immediately in NeuroGuard 360 Caregiver & Admin alert queue. "
        "Note: Automatic SMS, email, or WhatsApp dispatch is not configured in this local prototype — "
        "for a real medical emergency, call local emergency services directly."
    )
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO alerts
            (patient_id, alert_type, severity, title, message, status, delivery_note, is_demo, created_at)
            VALUES (?, 'emergency_sos', 'critical', 'Emergency Assistance Requested', ?, 'active', ?, 0, ?)
            """,
            (target_id, req.message.strip(), delivery_note, now_iso),
        )
        alert_row = dict(conn.execute("SELECT * FROM alerts WHERE id = ?", (cur.lastrowid,)).fetchone())
    return {"alert": alert_row}


@app.patch("/api/alerts/{alert_id}")
def update_alert_status(
    alert_id: int,
    req: AlertStatusUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Alert not found.")
        assert_can_access_patient(current_user, row["patient_id"])
        conn.execute(
            "UPDATE alerts SET status = ?, acknowledged_by = ?, acknowledged_at = ? WHERE id = ?",
            (req.status, current_user["id"], now_iso, alert_id),
        )
        updated = dict(conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone())
    return {"alert": updated}


@app.get("/api/messages")
def list_messages(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM caregiver_messages WHERE patient_id = ? ORDER BY created_at ASC",
            (target_id,),
        ).fetchall()
    return {"messages": [dict(r) for r in rows]}


@app.post("/api/messages")
def send_caregiver_message(
    req: CaregiverMessageRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, req.patient_id)
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO caregiver_messages (patient_id, sender_id, sender_role, sender_name, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (target_id, current_user["id"], current_user["role"], current_user["full_name"], req.message.strip(), now_iso),
        )
        row = dict(conn.execute("SELECT * FROM caregiver_messages WHERE id = ?", (cur.lastrowid,)).fetchone())
    return {"message": row}


# ---------------------------------------------------------------------------
# PDF Health Report & Data Export
# ---------------------------------------------------------------------------


@app.get("/api/reports/pdf")
def download_pdf_report(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        patient_row = conn.execute(
            "SELECT id, email, full_name, role, age, notes FROM users WHERE id = ?",
            (target_id,),
        ).fetchone()
        if patient_row is None:
            raise HTTPException(status_code=404, detail="Patient not found.")
        summary = _build_patient_summary(conn, target_id)
        eeg_rows = conn.execute(
            "SELECT * FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC LIMIT 10",
            (target_id,),
        ).fetchall()
        phys_rows = conn.execute(
            "SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 14",
            (target_id,),
        ).fetchall()
        diary_rows = conn.execute(
            "SELECT * FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 15",
            (target_id,),
        ).fetchall()
        alert_rows = conn.execute(
            "SELECT * FROM alerts WHERE patient_id = ? ORDER BY created_at DESC LIMIT 10",
            (target_id,),
        ).fetchall()

    pdf_bytes = build_health_report_pdf(
        patient=dict(patient_row),
        summary=summary,
        eeg_analyses=[_serialize_eeg_row(r, include_waveforms=False) for r in eeg_rows],
        phys_logs=[dict(r) for r in phys_rows],
        diary_entries=[dict(r) for r in diary_rows],
        alerts=[dict(r) for r in alert_rows],
    )
    filename = f"NeuroGuard360_Report_{target_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/export/json")
def export_patient_json(
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    with get_conn() as conn:
        patient = dict(
            conn.execute(
                "SELECT id, email, full_name, role, age, notes, created_at FROM users WHERE id = ?",
                (target_id,),
            ).fetchone()
        )
        eeg = [_serialize_eeg_row(r, include_waveforms=False) for r in conn.execute("SELECT * FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC", (target_id,)).fetchall()]
        phys = [dict(r) for r in conn.execute("SELECT * FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC", (target_id,)).fetchall()]
        diary = [dict(r) for r in conn.execute("SELECT * FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC", (target_id,)).fetchall()]
        alerts = [dict(r) for r in conn.execute("SELECT * FROM alerts WHERE patient_id = ? ORDER BY created_at DESC", (target_id,)).fetchall()]

    payload = {
        "exported_at_utc": datetime.now(timezone.utc).isoformat(),
        "disclaimer": "NeuroGuard 360 research & educational export. Non-diagnostic.",
        "patient": patient,
        "eeg_analyses": eeg,
        "physiological_logs": phys,
        "symptom_diary": diary,
        "alerts": alerts,
    }
    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="NeuroGuard360_Export_{target_id}.json"'},
    )


@app.get("/api/export/csv")
def export_patient_csv(
    dataset: Literal["phys", "diary", "eeg"] = Query(default="phys"),
    patient_id: Optional[int] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    target_id = _resolve_target_patient_id(current_user, patient_id)
    buf = io.StringIO()
    writer = csv.writer(buf)

    with get_conn() as conn:
        if dataset == "phys":
            rows = conn.execute(
                "SELECT recorded_at, heart_rate_bpm, hrv_ms, sleep_hours, activity_minutes, reported_stress, stress_index, notes, is_demo FROM physiological_logs WHERE user_id = ? ORDER BY recorded_at DESC",
                (target_id,),
            ).fetchall()
            writer.writerow(["recorded_at", "heart_rate_bpm", "hrv_ms", "sleep_hours", "activity_minutes", "reported_stress", "stress_index", "notes", "is_demo"])
            for r in rows:
                writer.writerow(list(r))
        elif dataset == "diary":
            rows = conn.execute(
                "SELECT occurred_at, severity, duration_minutes, symptoms, triggers, sleep_quality, medication_notes, observations, is_demo FROM symptom_diary WHERE user_id = ? ORDER BY occurred_at DESC",
                (target_id,),
            ).fetchall()
            writer.writerow(["occurred_at", "severity", "duration_minutes", "symptoms", "triggers", "sleep_quality", "medication_notes", "observations", "is_demo"])
            for r in rows:
                writer.writerow(list(r))
        else:
            rows = conn.execute(
                "SELECT created_at, source_label, prediction_category, confidence, sampling_rate_hz, duration_sec, is_simulated, is_demo FROM eeg_analyses WHERE user_id = ? ORDER BY created_at DESC",
                (target_id,),
            ).fetchall()
            writer.writerow(["created_at", "source_label", "prediction_category", "confidence", "sampling_rate_hz", "duration_sec", "is_simulated", "is_demo"])
            for r in rows:
                writer.writerow(list(r))

    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="NeuroGuard360_{dataset}_{target_id}.csv"'},
    )
